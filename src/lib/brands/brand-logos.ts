import { z } from 'zod';

/** The wire shape of POST /api/brand-logos, read by the route and by useBrandLogos. */
export const BRAND_LOGOS_ROUTE = '/api/brand-logos';
export const BRAND_LOGOS_MAX_IDS = 200;

export const brandLogosRequestSchema = z.object({
  brandIds: z.array(z.uuid()).min(1).max(BRAND_LOGOS_MAX_IDS),
});

/** Logo URL by brand id. A brand with no logo, or that the caller cannot access, has no entry. */
export const brandLogosResponseSchema = z.object({ logos: z.record(z.string(), z.string()) });
