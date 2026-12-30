'use client';

import {
  SCOUT_MANAGE_ROUTE,
  type ScoutManageInput,
  scoutPersonTaskViewSchema,
  scoutProposalViewSchema,
  scoutReportViewSchema,
  scoutStatusViewSchema,
  scoutWakeViewSchema,
  sentinelEpisodeListSchema,
  sentinelEvaluationSchema,
} from '@continuum/contracts';
import { z } from 'zod';
import { request } from '@/lib/api/http';

// A brand admin's Scout actions (plan 074 step 5). The Backend runs the same watchman_manage
// handler the MCP does, so the page gets the same admin gate and validation. Anyone else: 403.
// The sentinel_* reads are Continuum staff's only: a brand admin who is not staff gets 403 too.

export async function manageScout<T>(
  brandId: string,
  input: ScoutManageInput,
  result: z.ZodType<T>,
): Promise<T> {
  return request({
    path: SCOUT_MANAGE_ROUTE,
    method: 'POST',
    body: { brandId, input },
    schema: z.object({ status: z.literal('ok'), result }).transform((out) => out.result),
  });
}

export const scoutReads = {
  status: (brandId: string) =>
    manageScout(
      brandId,
      { action: 'status' },
      z.object({ watchmen: z.array(scoutStatusViewSchema) }),
    ),
  tasks: (brandId: string, scoutId: string) =>
    manageScout(
      brandId,
      { action: 'task_list', watchman_id: scoutId },
      z.object({ tasks: z.array(scoutPersonTaskViewSchema) }),
    ),
  reports: (brandId: string, scoutId: string) =>
    manageScout(
      brandId,
      { action: 'report_list', watchman_id: scoutId },
      z.object({ reports: z.array(scoutReportViewSchema) }),
    ),
  proposals: (brandId: string, scoutId: string) =>
    manageScout(
      brandId,
      { action: 'proposal_list', watchman_id: scoutId },
      z.object({ proposals: z.array(scoutProposalViewSchema) }),
    ),
  wakes: (brandId: string, scoutId: string) =>
    manageScout(
      brandId,
      { action: 'wake_list', watchman_id: scoutId },
      z.object({ wakes: z.array(scoutWakeViewSchema) }),
    ),
  sentinelEpisodes: (brandId: string) =>
    manageScout(
      brandId,
      { action: 'sentinel_list', sentinel_filter: 'all' },
      sentinelEpisodeListSchema,
    ),
  /** A read-only Sentinel run: what a live run would send now. Nothing is sent. */
  sentinelEvaluate: (brandId: string) =>
    manageScout(brandId, { action: 'sentinel_evaluate' }, sentinelEvaluationSchema),
};

export const scoutAgentQueryKeys = {
  all: (brandId: string) => ['scout-agent', brandId] as const,
  part: (brandId: string, part: string, scoutId?: string) =>
    ['scout-agent', brandId, part, scoutId ?? null] as const,
};
