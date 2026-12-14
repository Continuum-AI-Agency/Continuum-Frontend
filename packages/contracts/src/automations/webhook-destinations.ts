// A brand's signed outbound webhook destinations: where Meta CAPI forwarding and the
// headless, pipeline and studio run callbacks (callback_destination_id) deliver.

import { z } from 'zod';

export const automationWebhookDestinationSchema = z
  .object({
    id: z.string().uuid(),
    brandId: z.string().uuid(),
    name: z.string().min(1).max(120),
    url: z.string().url(),
    method: z.enum(['POST', 'PUT', 'PATCH']),
    enabled: z.boolean(),
    createdAt: z.string(),
  })
  .strict();
export type AutomationWebhookDestination = z.infer<typeof automationWebhookDestinationSchema>;

export const createAutomationWebhookDestinationRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    name: z.string().min(1).max(120),
    url: z.string().url().startsWith('https://'),
    method: z.enum(['POST', 'PUT', 'PATCH']).default('POST'),
  })
  .strict();

export const createAutomationWebhookDestinationResponseSchema = z
  .object({
    destination: automationWebhookDestinationSchema,
    signingSecret: z.string().min(32),
  })
  .strict();

export const listAutomationWebhookResourcesResponseSchema = z
  .object({
    destinations: z.array(automationWebhookDestinationSchema),
  })
  .strict();
