import { z } from 'zod';
import { lottieStructureSchema } from './lottie-structure';
import { templateParseSchema } from './template-source';

export const lottieParseSchema = templateParseSchema.extend({
  sourceFamily: z.literal('lottie'),
  lottie: lottieStructureSchema,
});
export type LottieParse = z.infer<typeof lottieParseSchema>;
export const lottieTemplateViewSchema = z.object({
  assetId: z.uuid(),
  versionId: z.uuid(),
  parse: lottieParseSchema,
});
export type LottieTemplateView = z.infer<typeof lottieTemplateViewSchema>;
export const lottieRenderRequestSchema = z
  .object({
    brandId: z.uuid(),
    versionId: z.uuid(),
    animationId: z.string().min(1),
    format: z.enum(['png', 'mp4']).default('png'),
    timeSec: z.number().nonnegative().default(0),
    values: z
      .record(
        z.string(),
        z.union([z.string().max(10000), z.array(z.number().min(0).max(1)).min(3).max(4)]),
      )
      .default({}),
  })
  .strict();
export type LottieRenderRequest = z.infer<typeof lottieRenderRequestSchema>;
export const lottieRenderResultSchema = z.object({
  assetId: z.uuid().optional(),
  versionId: z.uuid().optional(),
  sourceVersionId: z.uuid(),
  stored: z.boolean(),
  url: z.string().url(),
  format: z.enum(['png', 'mp4']),
  renderer: z.literal('micro-render'),
  qualification: z.literal('candidate'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  frameCount: z.number().int().positive(),
});
export type LottieRenderResult = z.infer<typeof lottieRenderResultSchema>;
