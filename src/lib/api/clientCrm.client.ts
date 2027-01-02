// Browser client for the Marca Uno "Altas" module on the Backend (CLIENT_CRM_API_PREFIX). Every
// answer is parsed against its `@continuum/contracts` schema, so a shape drift fails here, at the
// boundary, instead of as an undefined deep inside a chart.

import {
  CLIENT_CRM_API_PREFIX,
  type ClientCrmConfigResponse,
  type ClientCrmDashboardResponse,
  type ClientCrmPilotConfig,
  clientCrmConfigRequestSchema,
  clientCrmConfigResponseSchema,
  clientCrmDashboardResponseSchema,
} from '@/lib/api/clientCrm.contracts';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

export const CLIENT_CRM_DASHBOARD_PATH = `${CLIENT_CRM_API_PREFIX}/dashboard`;
export const CLIENT_CRM_CONFIG_PATH = `${CLIENT_CRM_API_PREFIX}/config`;

/** Every route is scoped by the `brandId` query: the Backend checks access against that brand. */
const forBrand = (path: string, brandId: string): string =>
  `${path}?${new URLSearchParams({ brandId })}`;

export function getClientCrmDashboard(
  brandId: string,
  signal?: AbortSignal,
): Promise<ClientCrmDashboardResponse> {
  return http.request({
    path: forBrand(CLIENT_CRM_DASHBOARD_PATH, brandId),
    schema: clientCrmDashboardResponseSchema,
    signal,
  });
}

export function getClientCrmConfig(
  brandId: string,
  signal?: AbortSignal,
): Promise<ClientCrmConfigResponse> {
  return http.request({
    path: forBrand(CLIENT_CRM_CONFIG_PATH, brandId),
    schema: clientCrmConfigResponseSchema,
    signal,
  });
}

export function putClientCrmConfig(
  brandId: string,
  config: ClientCrmPilotConfig,
): Promise<ClientCrmConfigResponse> {
  return http.request({
    path: forBrand(CLIENT_CRM_CONFIG_PATH, brandId),
    method: 'PUT',
    body: clientCrmConfigRequestSchema.parse(config),
    schema: clientCrmConfigResponseSchema,
  });
}

/** The Backend refused the caller (not staff, not a brand admin). */
export function isClientCrmForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}
