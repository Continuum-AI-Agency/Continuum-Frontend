import { z } from 'zod';
import { headlessAssetRefSchema } from './index';
import { generationProvenanceSchema, storyboardExternalIdsSchema } from './storyboard';

const stillStyle = z.enum(['live_action', 'anime', 'print_comic']);
const pixels = z
  .object({ width: z.number().int().positive(), height: z.number().int().positive() })
  .strict();

export const identityStillRequestSchema = z
  .object({
    externalIds: storyboardExternalIdsSchema.optional(),
    includeProvenance: z
      .boolean()
      .optional()
      .describe('Return the accepted prompt, generation model and pinned portraits.'),
    panel: headlessAssetRefSchema
      .optional()
      .describe('Pinned composition or master image to edit. Scored portraits stay separate.'),
    style: stillStyle.optional(),
    minimumPixels: pixels
      .optional()
      .describe(
        'Reject a smaller output without upscaling. This checks delivered pixels and does not select a custom provider resolution.',
      ),
    prompt: z.string().trim().min(1).max(4000),
    aspectRatio: z.enum(['1:1', '4:5', '9:16', '16:9', '3:2', '4:3']).default('16:9'),
    identities: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(80),
            portrait: headlessAssetRefSchema,
            minScore: z
              .number()
              .min(0)
              .max(1)
              .default(0.8)
              .describe(
                'Minimum vision judge confidence, not a calibrated face-recognition score.',
              ),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    budgetCapUsd: z.number().min(0.31).max(150),
  })
  .strict()
  .superRefine((request, ctx) => {
    if (request.style === 'print_comic' && !request.minimumPixels)
      ctx.addIssue({
        code: 'custom',
        path: ['minimumPixels'],
        message: 'Specify both minimum print dimensions in pixels.',
      });
    if (
      new Set(request.identities.map((person) => person.name.toLowerCase())).size !==
      request.identities.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['identities'],
        message: 'Identity names must be distinct.',
      });
    if (
      new Set(request.identities.map((person) => person.portrait.sha256)).size !==
      request.identities.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['identities'],
        message: 'Portraits must be distinct.',
      });
  });
export type IdentityStillRequest = z.output<typeof identityStillRequestSchema>;

export const identityStillResultSchema = z
  .object({
    status: z.literal('ready'),
    externalIds: storyboardExternalIdsSchema.optional(),
    provenance: generationProvenanceSchema.optional(),
    pixels: pixels.optional(),
    style: stillStyle.optional(),
    asset: headlessAssetRefSchema,
    identity: z
      .object({
        method: z.literal('vision_confidence'),
        model: z.string(),
        scores: z
          .array(
            z
              .object({
                name: z.string(),
                score: z.number().min(0).max(1),
                minScore: z.number().min(0).max(1),
              })
              .strict(),
          )
          .min(1)
          .max(4),
      })
      .strict(),
    attempts: z.number().int().min(1).max(2),
  })
  .strict();
