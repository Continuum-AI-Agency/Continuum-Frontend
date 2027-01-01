// A Home context for this unit's render tests (pacing, health, setup), built through the real
// readBrand / readHomeBoard so the mode, the verb and the goal are the ones a brand would get.
import {
  type HomeBrandSignals,
  type HomePortfolioSignal,
  readBrand,
  readHomeBoard,
} from '@continuum/contracts';
import { deriveDashboardSetup } from '@/components/dashboard/first-run/setupState';
import type { HomeAdAccount } from '@/lib/home/homeAccounts';
import type { HomeBoardContext } from '../../../types';

export const MARCA_UNO_META: HomeAdAccount = {
  id: 'act_700000000001009',
  name: 'Marca Uno',
  currency: 'MXN',
  platform: 'meta',
};

export const MARCA_UNO_GOOGLE: HomeAdAccount = {
  id: '7000001004',
  name: 'Marca Uno Google',
  currency: 'MXN',
  platform: 'google_ads',
};

export function portfolioSignal(overrides: Partial<HomePortfolioSignal> = {}): HomePortfolioSignal {
  return {
    id: '0fd6f383-6a70-4ce1-baf8-c869bc5d4aec',
    name: 'Conversaciones Whatsapp',
    applyMode: 'autopilot',
    status: 'active',
    autopilotPaused: false,
    pendingRecommendations: 0,
    pendingBudgetMoves: 0,
    staleForDays: null,
    rosterAbsent: false,
    ...overrides,
  };
}

export function homeCtx(
  options: {
    adAccounts?: HomeAdAccount[];
    signals?: Partial<HomeBrandSignals>;
    setup?: HomeBoardContext['setup'];
  } = {},
): HomeBoardContext {
  const adAccounts = options.adAccounts ?? [MARCA_UNO_META];
  const signals: HomeBrandSignals = {
    accounts: { ads: adAccounts.length, organic: 0 },
    savedGoal: null,
    business: null,
    portfolios: [portfolioSignal()],
    approvalRequired: false,
    ...options.signals,
  };
  const reading = readBrand(signals, 'en');
  return {
    brandId: '00000000-0000-4000-8000-0000000c1e02',
    brandName: 'Marca Uno',
    userId: 'user-1',
    adAccounts,
    organicAccounts: [],
    profileRows: [],
    reading,
    board: readHomeBoard(signals, { reading, language: 'en' }),
    setup:
      options.setup === undefined
        ? deriveDashboardSetup({
            hasConnectedProviders: adAccounts.length > 0,
            hasAssignedAccounts: adAccounts.length > 0,
            brandBook: null,
          })
        : options.setup,
    brandBookRefreshedAt: null,
  };
}
