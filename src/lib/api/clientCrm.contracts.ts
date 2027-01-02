// The one place Frontend code reads the names the client CRM module ("Altas" dashboard) still
// carries outside this repo: the shared contracts' exports, the Backend route prefix, the ad
// account class the Backend writes for the brand's own account, and the Backend bench's env var
// and account key. They are the pilot's original module name, and this repo is public, so every
// other Frontend file imports the generic names below instead. When the contracts, the Backend
// and the database drop that name, change this file and nothing else.

export {
  adaptEasyfitPrototypeKeys as adaptClientCrmPrototypeKeys,
  EASYFIT_BRAND_IDS as CLIENT_CRM_BRAND_IDS,
  EASYFIT_DATASET_BRAND_ID as CLIENT_CRM_DATASET_BRAND_ID,
  type EasyfitChipThreshold as ClientCrmChipThreshold,
  type EasyfitChipThresholds as ClientCrmChipThresholds,
  type EasyfitConfigResponse as ClientCrmConfigResponse,
  type EasyfitDashboardPayload as ClientCrmDashboardPayload,
  type EasyfitDashboardResponse as ClientCrmDashboardResponse,
  type EasyfitOfertasConfig as ClientCrmOfertasConfig,
  type EasyfitPilotConfig as ClientCrmPilotConfig,
  type EasyfitSource as ClientCrmSource,
  easyfitChipThresholdsSchema as clientCrmChipThresholdsSchema,
  easyfitConfigRequestSchema as clientCrmConfigRequestSchema,
  easyfitConfigResponseSchema as clientCrmConfigResponseSchema,
  easyfitDashboardPayloadSchema as clientCrmDashboardPayloadSchema,
  easyfitDashboardResponseSchema as clientCrmDashboardResponseSchema,
  easyfitOfertasConfigSchema as clientCrmOfertasConfigSchema,
  easyfitOfferClassSchema as clientCrmOfferClassSchema,
  easyfitPilotConfigSchema as clientCrmPilotConfigSchema,
  easyfitPilotoConfigSchema as clientCrmPilotoConfigSchema,
  easyfitPlanItemSchema as clientCrmPlanItemSchema,
  easyfitPlanTagSchema as clientCrmPlanTagSchema,
  isEasyfitBrand as isClientCrmBrand,
} from '@continuum/contracts';

import { easyfitAdAccountClassSchema } from '@continuum/contracts';

/** The Backend route prefix of the module (`GET /…/dashboard`, `GET|PUT /…/config`). */
export const CLIENT_CRM_API_PREFIX = '/easyfit';

/** The ad account class the payload gives the brand's own ads; every other class is "the other". */
export const CLIENT_CRM_OWN_AD_ACCOUNT = easyfitAdAccountClassSchema.enum.Easyfit;

/** The env var the Backend's `optimizer:e2e:bench` reads its brand from; FE benches share it. */
export const CLIENT_CRM_LEDGER_BRAND_ENV = 'EASYFIT_LEDGER_BRAND_ID';

/** The module's account in the Backend's `PAUSED_VERIFICATION_ACCOUNTS` (scripts/_bench). */
export const CLIENT_CRM_PAUSED_ACCOUNT_KEY = 'easyFit';
