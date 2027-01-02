// The adaptive board's fixed words in the page's language.
//
// The board's models are pure: they name a status, a filter or a bar in English and their tests read
// it there. What a person sees goes through `boardText` where it is drawn, which finds the phrase's
// message (messages/scale). A whole phrase is looked up; a phrase around a figure matches one
// pattern. Anything else comes back as it was: a campaign's name, or a sentence the reading already
// wrote in the account's language.

import { useLocale, useTranslations } from 'next-intl';
import { isUiLocale, type UiLocale } from '@/i18n/config';

export type ScaleCopy = ReturnType<typeof useTranslations<'scale'>>;

const BOARD_KEYS = {
  Result: 'boardResult',
  Decisions: 'boardDecisions',
  Portfolios: 'boardPortfolios',
  'Campaign mix': 'boardCampaignMix',
  'Auction share': 'boardAuctionShare',
  'Conversion signal': 'boardConversionSignal',
  'Search terms': 'boardSearchTerms',
  'Quality Score': 'boardQualityScore',
  Branches: 'boardBranches',
  'Delivery headroom': 'boardDeliveryHeadroom',
  'Optimization event': 'boardOptimizationEvent',
  Structure: 'boardStructure',
  'On track': 'boardOnTrack',
  'Above goal': 'boardAboveGoal',
  'No goal': 'boardNoGoal',
  'Lost its ad sets': 'boardLostItsAdSets',
  'Not read yet': 'boardNotReadYet',
  'Distance to goal': 'boardDistanceToGoal',
  Budget: 'boardBudget',
  Autopilot: 'boardAutopilot',
  'Autopilot paused': 'boardAutopilotPaused',
  Observe: 'boardObserve',
  Recommend: 'boardRecommend',
  'On goal': 'boardOnGoal',
  'On average': 'boardOnAverage',
  All: 'boardAll',
  Fix: 'boardFix',
  Grow: 'boardGrow',
  Clean: 'boardClean',
  High: 'boardHigh',
  Medium: 'boardMedium',
  Low: 'boardLow',
  'Everything else waits': 'boardEverythingElseWaits',
  'Read this first': 'boardReadThisFirst',
  'Fix in Meta': 'boardFixInMeta',
  'Fix in Google Ads': 'boardFixInGoogleAds',
  'Open in Meta Ads Manager': 'boardOpenInMetaAdsManager',
  'Open in Google Ads': 'boardOpenInGoogleAds',
  Approve: 'boardApprove',
  'Add to client checklist': 'boardAddToClientChecklist',
  'Acts on its own, within your limits.': 'boardActsOnItsOwnWithinYour',
  "The client's checklist comes from the Optimizer's cycle. Adding a card to it from here is not wired yet.":
    'boardTheClientsChecklistComesFromThe',
  'This finding carries no change Continuum can apply from here.':
    'boardThisFindingCarriesNoChangeContinuum',
  'The nightly account read writes this finding again every night, so it cannot be dismissed on its own yet.':
    'boardTheNightlyAccountReadWritesThis',
  'Waits until the account is fixed.': 'boardWaitsUntilTheAccountIsFixed',
  'Impressions lost to budget': 'boardImpressionsLostToBudget',
  'Budget now': 'boardBudgetNow',
  Proposed: 'boardProposed',
  'Current target': 'boardCurrentTarget',
  'Cost cap now': 'boardCostCapNow',
  'Portfolio CPA goal': 'boardPortfolioCPAGoal',
  'CTR before': 'boardCTRBefore',
  'CTR now': 'boardCTRNow',
  Portfolio: 'boardPortfolio',
  'Learning needs': 'boardLearningNeeds',
  Scheduled: 'boardScheduled',
  Poor: 'boardPoor',
  Average: 'boardAverage',
  Good: 'boardGood',
  Excellent: 'boardExcellent',
  Brand: 'boardBrand',
  Competitor: 'boardCompetitor',
  'Wrong intent': 'boardWrongIntent',
  'Other terms': 'boardOtherTerms',
  'Expected CTR': 'boardExpectedCTR',
  'Ad relevance': 'boardAdRelevance',
  'Landing page': 'boardLandingPage',
  'Below average': 'boardBelowAverage',
  'Above average': 'boardAboveAverage',
  "From the Optimizer's last cycle": 'boardFromTheOptimizersLastCycle',
  "Google's delivery status, from the Optimizer's last cycle":
    'boardGooglesDeliveryStatusFromTheOptimizers',
  'No campaign served on Search in this window.': 'boardNoCampaignServedOnSearchIn',
  'No campaign spent in this window.': 'boardNoCampaignSpentInThisWindow',
  'The Google Ads read has no campaigns yet.': 'boardGoogleReadNoCampaigns',
  'One campaign spent in this window: there is no mix to compare.':
    'boardOneCampaignSpentInThisWindow',
  "The Optimizer's findings on this account could not be read.":
    'boardTheOptimizersFindingsOnThisAccount',
  "the Optimizer's cards couldn't be read": 'boardCardsUnread',
  "the account profile wasn't read with the terms": 'boardTermsProfileUnread',
  'no brand terms are known for this account': 'boardTermsNoBrandTerms',
  'no Optimizer intent card this cycle (it opens at 3% of the term spend)':
    'boardTermsNoIntentCard',
  'The Google read came back incomplete': 'the_google_read_came_back_incomplete_e9e31a9',
  "The Optimizer's findings are not served for this account yet.":
    'boardTheOptimizersFindingsAreNotServed',
  "Google's campaign read failed": 'boardGooglesCampaignReadFailed',
  'Campaigns were not read for this account': 'boardCampaignsWereNotReadForThis',
  "Google's asset-group read failed": 'boardGooglesAssetGroupReadFailed',
  'Asset groups were not read for this account': 'boardAssetGroupsWereNotReadFor',
  "Google's search-term read failed": 'boardGooglesSearchTermReadFailed',
  'Search terms were not read for this account': 'boardSearchTermsWereNotReadFor',
  'Google Ads could not be read.': 'boardGoogleAdsCouldNotBeRead',
  'The Google Ads read did not answer.': 'boardGoogleReadNoAnswer',
  "Google Ads isn't connected, so no result is counted.": 'boardGoogleAdsIsntConnectedSoNo',
  'No Google Ads account is granted to this brand yet.': 'boardNoGoogleAdsAccountIsGranted',
  'Reading Google Ads needs the Operator, Admin or Owner role.':
    'boardReadingGoogleAdsNeedsTheOperator',
  'No live Google grant reaches this account.': 'boardNoLiveGoogleGrantReachesThis',
  "No live Google grant reaches this account, or this role can't read Google Ads.":
    'boardGoogleNoAccess',
  'Could not read which ad accounts this brand is granted.':
    'could_not_read_which_ad_accounts_this_brand_i_d05f8c7',
  'Google refused the login: reconnect Google to read the result.':
    'boardGoogleRefusedTheLoginReconnectGoogle',
  'Google Ads is not connected for this brand.': 'boardGoogleAdsIsNotConnectedFor',
  'No Google Ads account is granted to this brand.': 'boardNoGoogleAdsAccountIsGranted4115f',
  'Reading Google Ads needs the Operator, Admin or Owner role on this brand.':
    'boardReadingGoogleAdsNeedsTheOperator2d68f',
  'Google refused the login: reconnect Google to read this account.':
    'boardGoogleRefusedTheLoginReconnectGoogle08701',
  'No daily read counts these results, so there is no trend to draw.':
    'boardNoDailyReadCountsTheseResults',
  Purchase: 'boardPurchase',
  'Messaging conversation started': 'boardMessagingConversationStarted',
  Lead: 'boardLead',
  'Custom conversion': 'boardCustomConversion',
  'Other ad sets': 'boardOtherAdSets',
  'Ad sets not read': 'boardAdSetsNotRead',
  'Other ads': 'boardOtherAds',
  'Some of its ad sets are gone': 'boardSomeOfItsAdSetsAre',
  'No ad sets enrolled': 'boardNoAdSetsEnrolled',
  'Fix first': 'boardModeFix',
  'You approve': 'boardModeApprove',
  'Continuum recommends': 'boardModeRecommend',
  'Setting up': 'boardModeSetup',
} as const;

/** A phrase around a figure: the message's `v1`, `v2` are what the pattern caught. */
const BOARD_PATTERNS = [
  { match: /^(\d+%) under goal$/, key: 'boardUnderGoal' },
  { match: /^(\d+%) over goal$/, key: 'boardOverGoal' },
  { match: /^(\d+%) under average$/, key: 'boardUnderAverage' },
  { match: /^(\d+%) over average$/, key: 'boardOverAverage' },
  { match: /^Last (\d+) days$/, key: 'boardLastDays' },
  { match: /^(.*\d.*)\/day$/, key: 'boardDay' },
  { match: /^(.+) · (\d+) more$/, key: 'boardDotMore' },
  { match: /^(.+) · what Google reports$/, key: 'boardDotWhatGoogleReports' },
  {
    match: /^(.+) · Google's impression share on Search, per campaign$/,
    key: 'boardDotGooglesImpressionShareOnSearch',
  },
  {
    match: /^(.+) · the days Google showed no ad, from the Optimizer's last cycle$/,
    key: 'boardDotTheDaysGoogleShowedNo',
  },
  {
    match: /^(.+) · Google's read of the whole account$/,
    key: 'boardDotGooglesReadOfTheWhole',
  },
  {
    match: /^Last (\d+) days · as the conversion card counts them$/,
    key: 'boardLastDaysDotAsTheConversion',
  },
  { match: /^Last (\d+) days · (.+)$/, key: 'boardLastDaysDot' },
  { match: /^Actual, (\d+) days$/, key: 'boardActualDays' },
  { match: /^Waits for the fix first: (.+)$/, key: 'boardWaitsForTheFixFirst' },
  { match: /^Google's read failed: (.+)$/, key: 'boardGooglesReadFailed' },
  { match: /^Google Ads could not be read: (.+)$/, key: 'boardGoogleAdsCouldNotBeReadc6a95' },
  { match: /^The campaigns could not be read: (.+)$/, key: 'boardTheCampaignsCouldNotBeRead' },
  {
    match: /^The Google read came back incomplete: (.+)$/,
    key: 'boardGoogleReadIncompleteDetails',
  },
  { match: /^No live Google grant reaches (.+)\.$/, key: 'boardNoLiveGoogleGrantReaches' },
] as const;

/** A fixed phrase of the board in the page's language; any other text unchanged. */
export function boardText(text: string, uiText: ScaleCopy): string {
  if (Object.hasOwn(BOARD_KEYS, text)) return uiText(BOARD_KEYS[text as keyof typeof BOARD_KEYS]);
  for (const { match, key } of BOARD_PATTERNS) {
    const caught = match.exec(text);
    if (caught) return uiText(key, { v1: caught[1] ?? '', v2: caught[2] ?? '' });
  }
  return text;
}

export type BoardText = (text: string) => string;

/** `boardText` in the page's language. */
export function useBoardText(): BoardText {
  const uiText = useTranslations('scale');
  return (text) => boardText(text, uiText);
}

/** The page's language as a date locale; a page without one reads in English. */
export function useBoardLocale(): UiLocale {
  const locale = useLocale();
  return isUiLocale(locale) ? locale : 'en';
}
