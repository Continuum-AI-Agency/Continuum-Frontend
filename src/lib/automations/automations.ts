'use client';

// Browser API + React Query hooks for what the retired automation builder left
// behind: a brand's signed webhook destinations (Meta CAPI forwarding and run
// callbacks) and the member feed behind the emailed Continuum Report's recipient
// picker. Calls the Backend directly per the FE API-layer rule; every payload
// parses through @continuum/contracts schemas.

import {
  type AutomationWebhookDestination,
  createAutomationWebhookDestinationResponseSchema,
  type ListRecipientCandidatesResponse,
  listAutomationWebhookResourcesResponseSchema,
  listRecipientCandidatesResponseSchema,
  type RecipientCandidate,
} from '@continuum/contracts';
import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { http } from '@/lib/api/http';

export async function fetchAutomationWebhookResources(brandId: string): Promise<{
  destinations: AutomationWebhookDestination[];
}> {
  return http.request({
    path: `/api/automations/webhooks?brandId=${encodeURIComponent(brandId)}`,
    method: 'GET',
    schema: listAutomationWebhookResourcesResponseSchema,
  });
}

export async function createAutomationWebhookDestination(input: {
  brandId: string;
  name: string;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH';
}): Promise<z.infer<typeof createAutomationWebhookDestinationResponseSchema>> {
  return http.request({
    path: '/api/automations/webhook-destinations',
    method: 'POST',
    body: input,
    schema: createAutomationWebhookDestinationResponseSchema,
  });
}

export async function fetchRecipientCandidates(brandId: string): Promise<RecipientCandidate[]> {
  const result = await http.request<ListRecipientCandidatesResponse>({
    path: `/api/automations/recipient-candidates?brandId=${encodeURIComponent(brandId)}`,
    method: 'GET',
    schema: listRecipientCandidatesResponseSchema,
  });
  return result.candidates;
}

const recipientCandidatesQueryKey = (brandId?: string) =>
  ['automation-recipient-candidates', brandId] as const;

export function useRecipientCandidates(brandId?: string) {
  return useQuery({
    queryKey: recipientCandidatesQueryKey(brandId),
    queryFn: () => fetchRecipientCandidates(brandId as string),
    enabled: Boolean(brandId),
  });
}
