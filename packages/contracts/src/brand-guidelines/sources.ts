import { z } from 'zod';

// What a brand guideline version was built from, stored on brand_profiles.brand_guidelines.sources
// by the generate_brand_guideline edge function and read back by Settings and the MCP
// brand_knowledge tool. The user-edited brand.md is the top source: its colours and fonts are
// written into the guideline verbatim, so `brand_md.colors` / `brand_md.fonts` name exactly what
// was enforced. A restore copies an older version and records which one in `restored_from`.
// The edge function mirrors this shape in supabase/functions/generate_brand_guideline/lib.ts;
// its lib.test.ts parses that output with this schema so the two cannot drift.

export const brandGuidelineBrandMdOriginSchema = z.enum(['edited', 'generated']);
export type BrandGuidelineBrandMdOrigin = z.infer<typeof brandGuidelineBrandMdOriginSchema>;

export const brandGuidelineSourcesSchema = z.object({
  brand_md: z.object({
    used: z.boolean(),
    // 'edited' = the brand's own corrections (brand_md_edited); 'generated' = the analysis output.
    origin: brandGuidelineBrandMdOriginSchema.nullable(),
    colors: z.array(z.string()).default([]),
    fonts: z.array(z.string()).default([]),
  }),
  brand_report: z.object({ used: z.boolean() }),
  documents: z.object({
    count: z.number().int().nonnegative(),
    names: z.array(z.string()).default([]),
  }),
  onboarding: z.object({ used: z.boolean() }),
  restored_from: z
    .object({ guideline_id: z.string().uuid(), version: z.number().int().positive() })
    .nullable()
    .default(null),
});
export type BrandGuidelineSources = z.infer<typeof brandGuidelineSourcesSchema>;

/** The stored `sources` value, or null for rows written before it was recorded (or malformed). */
export function readBrandGuidelineSources(value: unknown): BrandGuidelineSources | null {
  const parsed = brandGuidelineSourcesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** What generate_brand_guideline answers for a generate or a restore. */
export const brandGuidelineWriteResultSchema = z.object({
  ok: z.literal(true),
  guidelineId: z.string().uuid().optional(),
  version: z.number().int().positive().optional(),
  skipped: z.literal('exists').optional(),
  sources: brandGuidelineSourcesSchema.optional(),
});
export type BrandGuidelineWriteResult = z.infer<typeof brandGuidelineWriteResultSchema>;
