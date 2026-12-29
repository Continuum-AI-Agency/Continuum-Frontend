'use client';

// A person's own watches (plan 079): the app sends the same `automation` command the MCP does,
// through watchman_manage, so both surfaces share one owner gate, one validation and one set of
// durable ids. The Backend answers {status, action, result}; a refusal arrives as an ApiError.

import {
  type AutomationCommand,
  type AutomationResult,
  SCOUT_MANAGE_ROUTE,
  type ScoutAutomationResponse,
  scoutAutomationResponseSchema,
} from '@continuum/contracts/scout/agent';
import { request } from '@/lib/api/http';

export async function runAutomation(
  brandId: string,
  automation: AutomationCommand,
): Promise<AutomationResult> {
  const response = await request<ScoutAutomationResponse>({
    path: SCOUT_MANAGE_ROUTE,
    method: 'POST',
    body: { brandId, input: { action: 'automation', automation } },
    schema: scoutAutomationResponseSchema,
  });
  return response.result;
}

export const automationQueryKeys = {
  all: (brandId: string) => ['scout-automation', brandId] as const,
  dashboard: (brandId: string) => ['scout-automation', brandId, 'dashboard'] as const,
  capabilities: (brandId: string) => ['scout-automation', brandId, 'capabilities'] as const,
  history: (brandId: string, watchId: string) =>
    ['scout-automation', brandId, 'history', watchId] as const,
};
