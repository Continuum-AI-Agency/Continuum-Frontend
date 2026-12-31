// H13 Account doctor: a list of checks, each with where it is fixed. No score: a 0–100 number would
// need weights nobody has decided, so the headline is "N of M checks pass", counted only over the
// checks that could be read. A check whose source is not here or whose read failed is listed as
// not readable, never as passing.
//
// The checks, in order, and where each comes from:
//   - Optimizer portfolios: the reading's issues (ctx.reading.issues — stale, lost its campaigns,
//     autopilot paused), one failing check each; with none, one passing check over the active
//     portfolios (optimizer_list_portfolios).
//   - Google delivery, per Google Ads account: the engine's account-wide google_delivery_issue card
//     (optimizer_get_platform_cards, google_ads) in the Google tab's own words
//     (googleDeliveryStatusOf). A single dark campaign is that campaign's card, not the account's
//     status. An account no portfolio watches has no card either way: not readable.
//   - Measurement, per ad account: the guards of the account's daily read
//     (optimizer_get_account_read → read.guards[]), one failing check per guard; a read with no
//     guard passes; no read stored is not readable.
//   - Setup: the first-run setup's tracked steps (deriveDashboardSetup).
//   - Hygiene: the Backend's Account hygiene read (R5), naming violations and ads running longer
//     than 30 days. `ok` passes, `warn` and `fail` need fixing, `unknown` stays not readable: a
//     brand that never chose a naming convention is not in violation of one. Until the Backend
//     deploys, both are listed as not readable yet.
//
// Disconnected accounts are not a check: an account whose grant is revoked drops out of the
// brand's integration summary (it is not in ctx.adAccounts at all), and no stored per-account
// connection status exists (integration_accounts_assets.status is null on 312 of 313 Meta ad
// accounts, 2026-11-03).
//
// Headline (bench anchor): `data-value` = the passing count, `data-total` = the readable count
// (passing + failing); see the reads above for the direct SQL of each check.
//
// Every sentence written here is in the brand's language (the reading's, `inputs.language`): a
// Spanish brand's Home read «Open in the Optimizer» under Spanish titles (2026-12-30).

import {
  ACCOUNT_DETECTOR_META,
  type AccountCandidate,
  HOME_STALE_AD_DAYS,
  type HomeAccountHygieneData,
  type HomeBoardLanguage,
  type HomeHygieneCheck,
  type HomeHygieneCheckId,
  type HomeHygieneExample,
  type HomeHygieneStatus,
  type HomeIssue,
  type HomeReadMissingReason,
  type PortfolioListItem,
  titleText,
} from '@continuum/contracts';
import type { DashboardSetupState } from '@/components/dashboard/first-run/setupState';
import { googleDeliveryStatusOf } from '@/components/paid-media/optimizer/sections/platforms/googleDeliveryStatusModel';
import type {
  AccountReadEnvelope,
  PlatformCardsState,
} from '@/components/paid-media/optimizer/useOptimizerData';
import type { HomeAdAccount } from '@/lib/home/homeAccounts';
import { bareAccountId } from '@/lib/paid-media/accountId';
import type { HomeReadLoad } from '../../homeRead';
import { optimizerHref } from '../pacing/pacingModel';

export type DoctorPortfolio = Pick<
  PortfolioListItem,
  'id' | 'name' | 'status' | 'apply_mode' | 'ad_account_id' | 'platforms'
>;

export type DoctorPortfoliosRead =
  | { status: 'pending' }
  | { status: 'error' }
  | { status: 'ready'; rows: readonly DoctorPortfolio[] };

export type DoctorAccountRead = {
  account: HomeAdAccount;
  status: 'pending' | 'error' | 'success';
  data: AccountReadEnvelope | undefined;
};

export type DoctorInputs = {
  issues: readonly HomeIssue[];
  portfolios: DoctorPortfoliosRead;
  adAccounts: readonly HomeAdAccount[];
  accountReads: readonly DoctorAccountRead[];
  /** Null when the brand has no Google Ads account (nothing is read). */
  googleCards: PlatformCardsState | null;
  setup: DashboardSetupState | null;
  hygiene: HomeReadLoad<HomeAccountHygieneData>;
  /** The brand's language (the reading's): every sentence the checks write is in it. */
  language: HomeBoardLanguage;
};

export type DoctorCheckStatus = 'pass' | 'fail' | 'loading' | 'unreadable';
export type DoctorFix = { label: string; href: string; external: boolean };

export type DoctorCheck = {
  id: string;
  label: string;
  detail: string;
  status: DoctorCheckStatus;
  fix: DoctorFix | null;
  /** The hygiene read's own verdict, which `status` folds `warn` and `fail` into. */
  hygiene?: HomeHygieneStatus;
  /** The worst of what failed, in the read's words. */
  examples?: readonly HomeHygieneExample[];
};

export type DoctorView =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'missing'; reason: string }
  | { state: 'ready'; checks: DoctorCheck[]; passing: number; failing: number; total: number };

type DoctorWords = {
  missing: string;
  openOptimizer: string;
  openGoogleAds: string;
  portfolioIssue: string;
  portfoliosLabel: string;
  portfoliosUnread: string;
  portfoliosFresh: string;
  portfoliosFreshDetail: (active: number) => string;
  deliveryLabel: (account: string) => string;
  deliveryUnread: string;
  deliveryUnwatched: string;
  deliveryPass: string;
  measurementLabel: (account: string) => string;
  measurementUnread: string;
  measurementNoRead: string;
  measurementPass: string;
  hygieneLabel: Record<HomeHygieneCheckId, string>;
  hygienePending: Record<HomeHygieneCheckId, string>;
  notReadableYet: string;
  noMetaAccount: string;
  metaNotSynced: string;
};

const PHASE_B_EN = 'not readable yet: Continuum does not read this across the account yet.';

const WORDS: Record<HomeBoardLanguage, DoctorWords> = {
  en: {
    missing: 'Nothing here can be checked yet — connect an ad account in Settings.',
    openOptimizer: 'Open in the Optimizer',
    openGoogleAds: 'Open in Google Ads',
    portfolioIssue: 'The Optimizer cannot rely on this portfolio until it is fixed there.',
    portfoliosLabel: 'Optimizer portfolios',
    portfoliosUnread: 'The Optimizer’s portfolios could not be read right now.',
    portfoliosFresh: 'Every active portfolio reads fresh data',
    portfoliosFreshDetail: (active) =>
      `${active} ${active === 1 ? 'active portfolio' : 'active portfolios'}: none has gone stale or lost its campaigns, and autopilot runs wherever it is on.`,
    deliveryLabel: (account) => `${account}: Google shows this account’s ads`,
    deliveryUnread: 'The Optimizer’s Google findings could not be read right now.',
    deliveryUnwatched:
      'No Optimizer portfolio watches this account’s delivery, so it is not readable yet. Group its campaigns in a portfolio to have it checked daily.',
    deliveryPass: 'The Optimizer’s daily check finds campaigns serving on this account.',
    measurementLabel: (account) => `${account}: measurement guards pass`,
    measurementUnread: 'This account’s daily read could not be read right now.',
    measurementNoRead:
      'No daily read is stored for this account yet, so its measurement is not readable.',
    measurementPass: 'Today’s read found nothing wrong with how results are counted.',
    hygieneLabel: {
      naming: 'Campaign and ad names follow the naming convention',
      stale_ads: `No ad has run longer than ${HOME_STALE_AD_DAYS} days`,
    },
    hygienePending: {
      naming: `Naming violations are ${PHASE_B_EN}`,
      stale_ads: `Ad age is ${PHASE_B_EN}`,
    },
    notReadableYet: PHASE_B_EN,
    noMetaAccount: 'The brand has no Meta ad account to check.',
    metaNotSynced: 'The brand’s Meta ads have not synced recently enough to check.',
  },
  es: {
    missing:
      'Todavía no hay nada que revisar aquí: conecta una cuenta publicitaria en Configuración.',
    openOptimizer: 'Abrir en el Optimizador',
    openGoogleAds: 'Abrir en Google Ads',
    portfolioIssue: 'El Optimizador no puede confiar en esta cartera hasta que la arregles ahí.',
    portfoliosLabel: 'Carteras del Optimizador',
    portfoliosUnread: 'Las carteras del Optimizador no se pudieron leer en este momento.',
    portfoliosFresh: 'Todas las carteras activas leen datos al día',
    portfoliosFreshDetail: (active) =>
      `${active} ${active === 1 ? 'cartera activa' : 'carteras activas'}: ninguna se quedó sin datos nuevos ni perdió sus campañas, y el piloto automático corre donde está encendido.`,
    deliveryLabel: (account) => `${account}: Google muestra los anuncios de esta cuenta`,
    deliveryUnread: 'Los hallazgos de Google del Optimizador no se pudieron leer en este momento.',
    deliveryUnwatched:
      'Ninguna cartera del Optimizador vigila la entrega de esta cuenta, así que todavía no se puede leer. Agrupa sus campañas en una cartera para que se revise a diario.',
    deliveryPass:
      'La revisión diaria del Optimizador encuentra campañas publicándose en esta cuenta.',
    measurementLabel: (account) => `${account}: la medición pasa sus controles`,
    measurementUnread: 'La lectura diaria de esta cuenta no se pudo leer en este momento.',
    measurementNoRead:
      'Todavía no hay una lectura diaria guardada para esta cuenta, así que su medición no se puede leer.',
    measurementPass: 'La lectura de hoy no encontró nada mal en cómo se cuentan los resultados.',
    hygieneLabel: {
      naming: 'Los nombres de campañas y anuncios siguen la convención de nombres',
      stale_ads: `Ningún anuncio lleva más de ${HOME_STALE_AD_DAYS} días activo`,
    },
    hygienePending: {
      naming:
        'Las infracciones de nombres todavía no se pueden leer: Continuum aún no las lee en toda la cuenta.',
      stale_ads:
        'La antigüedad de los anuncios todavía no se puede leer: Continuum aún no la lee en toda la cuenta.',
    },
    notReadableYet: 'Todavía no se puede leer: Continuum aún no lo lee en toda la cuenta.',
    noMetaAccount: 'La marca no tiene una cuenta publicitaria de Meta que revisar.',
    metaNotSynced:
      'Los anuncios de Meta de la marca no se sincronizaron lo bastante recientemente para revisarlos.',
  },
};

/** The English "nothing to check" sentence (the Spanish one is in WORDS). */
export const DOCTOR_MISSING = WORDS.en.missing;

function optimizerFix(adAccountId: string | null, words: DoctorWords): DoctorFix {
  return { label: words.openOptimizer, href: optimizerHref(adAccountId), external: false };
}

function sameAccount(a: string | null, b: string): boolean {
  return a !== null && bareAccountId(a) === bareAccountId(b);
}

function portfolioChecks(
  issues: readonly HomeIssue[],
  portfolios: DoctorPortfoliosRead,
  words: DoctorWords,
): DoctorCheck[] {
  const rows = portfolios.status === 'ready' ? portfolios.rows : [];
  if (issues.length > 0) {
    return issues.map((issue, index) => ({
      id: `issue:${issue.portfolioId}:${index}`,
      label: issue.title,
      detail: words.portfolioIssue,
      status: 'fail',
      fix: optimizerFix(
        rows.find((row) => row.id === issue.portfolioId)?.ad_account_id ?? null,
        words,
      ),
    }));
  }
  if (portfolios.status === 'pending') {
    return [
      { id: 'portfolios', label: words.portfoliosLabel, detail: '', status: 'loading', fix: null },
    ];
  }
  if (portfolios.status === 'error') {
    return [
      {
        id: 'portfolios',
        label: words.portfoliosLabel,
        detail: words.portfoliosUnread,
        status: 'unreadable',
        fix: null,
      },
    ];
  }
  const acting = rows.filter((row) => row.status === 'active' && row.apply_mode !== 'observe');
  if (acting.length === 0) return [];
  return [
    {
      id: 'portfolios',
      label: words.portfoliosFresh,
      detail: words.portfoliosFreshDetail(acting.length),
      status: 'pass',
      fix: optimizerFix(null, words),
    },
  ];
}

/** The Google cards on one account: a card's portfolios name its account; with one Google
 *  account on the brand, every Google card is that account's. */
function cardsOnAccount(
  cards: readonly AccountCandidate[],
  account: HomeAdAccount,
  rows: readonly DoctorPortfolio[],
  googleAccounts: number,
): AccountCandidate[] {
  if (googleAccounts === 1) return [...cards];
  return cards.filter((card) =>
    card.portfolio_ids.some((id) =>
      sameAccount(rows.find((row) => row.id === id)?.ad_account_id ?? null, account.id),
    ),
  );
}

function watched(
  account: HomeAdAccount,
  rows: readonly DoctorPortfolio[],
  googleAccounts: number,
): boolean {
  return rows.some(
    (row) =>
      row.status === 'active' &&
      (sameAccount(row.ad_account_id, account.id) ||
        (googleAccounts === 1 && row.platforms.includes('google_ads'))),
  );
}

function deliveryCheck(
  account: HomeAdAccount,
  cards: PlatformCardsState | null,
  portfolios: DoctorPortfoliosRead,
  googleAccounts: number,
  words: DoctorWords,
): DoctorCheck {
  const id = `delivery:${account.id}`;
  const label = words.deliveryLabel(account.name);
  if (!cards || cards.status === 'loading' || portfolios.status === 'pending') {
    return { id, label, detail: '', status: 'loading', fix: null };
  }
  if (cards.status !== 'ready' || portfolios.status === 'error') {
    return {
      id,
      label,
      detail: words.deliveryUnread,
      status: 'unreadable',
      fix: null,
    };
  }
  const status = googleDeliveryStatusOf(
    cardsOnAccount(cards.cards, account, portfolios.rows, googleAccounts),
  );
  if (status) {
    return {
      id,
      label: `${account.name}: ${status.title}`,
      detail: status.detail,
      status: 'fail',
      fix: { label: words.openGoogleAds, href: status.href, external: true },
    };
  }
  if (!watched(account, portfolios.rows, googleAccounts)) {
    return {
      id,
      label,
      detail: words.deliveryUnwatched,
      status: 'unreadable',
      fix: optimizerFix(account.id, words),
    };
  }
  return {
    id,
    label,
    detail: words.deliveryPass,
    status: 'pass',
    fix: null,
  };
}

function measurementChecks(read: DoctorAccountRead, words: DoctorWords): DoctorCheck[] {
  const { account } = read;
  const id = `measurement:${account.id}`;
  const label = words.measurementLabel(account.name);
  if (read.status === 'pending') return [{ id, label, detail: '', status: 'loading', fix: null }];
  if (read.status === 'error') {
    return [
      {
        id,
        label,
        detail: words.measurementUnread,
        status: 'unreadable',
        fix: null,
      },
    ];
  }
  const guards = read.data?.read?.guards;
  if (!guards) {
    return [
      {
        id,
        label,
        detail: words.measurementNoRead,
        status: 'unreadable',
        fix: null,
      },
    ];
  }
  if (guards.length === 0) {
    return [
      {
        id,
        label,
        detail: words.measurementPass,
        status: 'pass',
        fix: null,
      },
    ];
  }
  return guards.map((guard) => ({
    id: `guard:${account.id}:${guard.id}`,
    label: `${account.name}: ${ACCOUNT_DETECTOR_META[guard.detector].label}`,
    detail: guard.title ? titleText(guard.title) : guard.impact_basis,
    status: 'fail',
    fix: optimizerFix(account.id, words),
  }));
}

function setupChecks(setup: DashboardSetupState | null): DoctorCheck[] {
  if (!setup) return [];
  return setup.steps
    .filter((step) => step.tracked)
    .map((step) => ({
      id: `setup:${step.id}`,
      label: step.label,
      detail: step.description,
      status: step.status === 'done' ? 'pass' : 'fail',
      fix: step.status === 'done' ? null : { label: step.cta, href: step.href, external: false },
    }));
}

function missingDetail(reason: HomeReadMissingReason, words: DoctorWords): string {
  switch (reason) {
    case 'no_ad_account':
    case 'no_organic_account':
    case 'no_portfolio':
      return words.noMetaAccount;
    case 'no_data':
      return words.metaNotSynced;
    case 'not_deployed':
    case 'no_goal_target':
      return words.notReadableYet;
  }
}

const HYGIENE_IDS: readonly HomeHygieneCheckId[] = ['naming', 'stale_ads'];

const HYGIENE_STATUS: Record<HomeHygieneStatus, DoctorCheckStatus> = {
  ok: 'pass',
  warn: 'fail',
  fail: 'fail',
  unknown: 'unreadable',
};

function hygieneCheck(check: HomeHygieneCheck, words: DoctorWords): DoctorCheck {
  const status = HYGIENE_STATUS[check.status];
  return {
    id: `hygiene:${check.id}`,
    label: words.hygieneLabel[check.id],
    detail: check.detail,
    status,
    hygiene: check.status,
    examples: check.examples,
    fix: status === 'fail' && check.id === 'stale_ads' ? optimizerFix(null, words) : null,
  };
}

function hygieneChecks(
  hygiene: HomeReadLoad<HomeAccountHygieneData>,
  words: DoctorWords,
): DoctorCheck[] {
  if (hygiene.status === 'ready') {
    return hygiene.data.checks.map((check) => hygieneCheck(check, words));
  }
  const unread = (
    id: HomeHygieneCheckId,
    detail: string,
    status: DoctorCheckStatus,
  ): DoctorCheck => ({
    id: `hygiene:${id}`,
    label: words.hygieneLabel[id],
    detail,
    status,
    fix: null,
  });
  return HYGIENE_IDS.map((id) => {
    if (hygiene.status === 'loading') return unread(id, '', 'loading');
    if (hygiene.status === 'missing') {
      return unread(id, missingDetail(hygiene.missing.reason, words), 'unreadable');
    }
    return unread(id, words.hygienePending[id], 'unreadable');
  });
}

function everyRemoteReadFailed(inputs: DoctorInputs): boolean {
  const cardsFailed =
    inputs.googleCards === null ||
    inputs.googleCards.status === 'error' ||
    inputs.googleCards.status === 'unavailable';
  return (
    inputs.portfolios.status === 'error' &&
    inputs.accountReads.every((read) => read.status === 'error') &&
    cardsFailed
  );
}

export function doctorView(inputs: DoctorInputs): DoctorView {
  const words = WORDS[inputs.language];
  const googleAccounts = inputs.adAccounts.filter((account) => account.platform === 'google_ads');
  const checks: DoctorCheck[] = [
    ...portfolioChecks(inputs.issues, inputs.portfolios, words),
    ...googleAccounts.map((account) =>
      deliveryCheck(account, inputs.googleCards, inputs.portfolios, googleAccounts.length, words),
    ),
    ...inputs.accountReads.flatMap((read) => measurementChecks(read, words)),
    ...setupChecks(inputs.setup),
    ...hygieneChecks(inputs.hygiene, words),
  ];
  if (checks.some((check) => check.status === 'loading')) return { state: 'loading' };
  if (everyRemoteReadFailed(inputs)) return { state: 'error' };
  const passing = checks.filter((check) => check.status === 'pass').length;
  const failing = checks.filter((check) => check.status === 'fail').length;
  if (passing + failing === 0) return { state: 'missing', reason: words.missing };
  return { state: 'ready', checks, passing, failing, total: passing + failing };
}

/** The checks to fix first: failing ones, in list order. */
export function failingChecks(checks: readonly DoctorCheck[]): DoctorCheck[] {
  return checks.filter((check) => check.status === 'fail');
}
