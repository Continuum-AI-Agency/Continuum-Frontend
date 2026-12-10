import { z } from 'zod';

const raw = z.record(z.string(), z.unknown());
export const lottieFieldSchema = z.object({
  key: z.string().min(1),
  name: z.string(),
  kind: z.enum(['text', 'color']),
  target: z.object({ animationId: z.string().min(1), pointer: z.string().startsWith('/') }),
  default: z.union([z.string(), z.array(z.number())]),
  exposed: z.boolean(),
});
export const lottieAnimationSchema = z.object({
  id: z.string().min(1),
  version: z.string().optional(),
  name: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  fps: z.number().positive(),
  inFrame: z.number(),
  outFrame: z.number(),
  durationSec: z.number().positive(),
  layers: z.array(raw),
  assets: z.array(raw),
  fonts: z.unknown(),
  glyphs: z.unknown(),
  markers: z.unknown(),
  slots: z.unknown(),
});
export const lottieStructureSchema = z.object({
  authority: z.literal('lottie-library-rust'),
  container: z.enum(['json', 'dotlottie']),
  animations: z.array(lottieAnimationSchema).min(1).max(64),
  fields: z.array(lottieFieldSchema),
  manifest: z.unknown(),
  members: z.array(z.string()),
  renderQualification: z.literal('unqualified'),
});
export type LottieStructure = z.infer<typeof lottieStructureSchema>;
export type LottieAnimation = z.infer<typeof lottieAnimationSchema>;
