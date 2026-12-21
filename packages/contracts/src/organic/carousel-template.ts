import { z } from 'zod';

/**
 * The brand's default carousel template: the Forge template every carousel draft is painted
 * through at realize time, one slide per card. Set and cleared by a brand owner, admin or
 * operator — in the Forge template page or through MCP `library_manage`. A template is named
 * by its render key and render workspace; the revision is NOT stored here: revisions are
 * immutable, so realize pins whatever is the template's head at that moment and stamps it on
 * each produced asset (`OrganicAssetTemplateStamp`).
 */
export const brandDefaultCarouselTemplateSchema = z
  .object({
    templateKey: z.string().min(1),
    bindingId: z.string().uuid(),
    setBy: z.string().uuid().nullable(),
    updatedAt: z.string().min(1),
  })
  .strict();
export type BrandDefaultCarouselTemplate = z.infer<typeof brandDefaultCarouselTemplateSchema>;

/** GET / PUT / DELETE `/api/ai-studio/templates/carousel-default` all answer with this. */
export const brandDefaultCarouselTemplateResponseSchema = z
  .object({ default: brandDefaultCarouselTemplateSchema.nullable() })
  .strict();
export type BrandDefaultCarouselTemplateResponse = z.infer<
  typeof brandDefaultCarouselTemplateResponseSchema
>;

export const setBrandDefaultCarouselTemplateRequestSchema = z
  .object({
    brandId: z.string().uuid(),
    templateKey: z.string().trim().min(1).max(200),
    /** Only when the key lives in two render workspaces; otherwise the brand's own is used. */
    bindingId: z.string().uuid().optional(),
  })
  .strict();
export type SetBrandDefaultCarouselTemplateRequest = z.infer<
  typeof setBrandDefaultCarouselTemplateRequestSchema
>;

/**
 * Which template — and which immutable revision of it — painted one published asset. Written
 * on every `publishingAssets[i]` an organic template render produces. The revision triple is
 * null only for a template that predates the revision registry (it renders by its bytes and
 * has no revision to name); `templateKey` + `bindingId` always say which template it was.
 */
export const organicAssetTemplateStampSchema = z
  .object({
    templateKey: z.string().min(1),
    bindingId: z.string().uuid(),
    templateId: z.string().uuid().nullable(),
    variantId: z.string().uuid().nullable(),
    revisionId: z.string().uuid().nullable(),
    renderJobId: z.string().uuid(),
  })
  .strict();
export type OrganicAssetTemplateStamp = z.infer<typeof organicAssetTemplateStampSchema>;
