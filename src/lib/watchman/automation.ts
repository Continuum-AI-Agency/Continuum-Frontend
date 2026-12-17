'use client';

// A person's own watches (plan 079): the app sends the same `automation` command the MCP does,
// through watchman_manage, so both surfaces share one owner gate, one validation and one set of
// durable ids. The Backend answers {status, action, result}; a refusal arrives as an ApiError.

import {
  type AutomationCommand,
  type AutomationResult,
  WATCHMAN_MANAGE_ROUTE,
  type WatchmanAutomationResponse,
  watchmanAutomationResponseSchema,
} from '@continuum/contracts/watchman';
import { request } from '@/lib/api/http';

export async function runAutomation(
  brandId: string,
  automation: AutomationCommand,
): Promise<AutomationResult> {
  const response = await request<WatchmanAutomationResponse>({
    path: WATCHMAN_MANAGE_ROUTE,
    method: 'POST',
    body: { brandId, input: { action: 'automation', automation } },
    schema: watchmanAutomationResponseSchema,
  });
  return response.result;
}

export const automationQueryKeys = {
  all: (brandId: string) => ['watchman-automation', brandId] as const,
  dashboard: (brandId: string) => ['watchman-automation', brandId, 'dashboard'] as const,
  capabilities: (brandId: string) => ['watchman-automation', brandId, 'capabilities'] as const,
  history: (brandId: string, watchId: string) =>
    ['watchman-automation', brandId, 'history', watchId] as const,
};
