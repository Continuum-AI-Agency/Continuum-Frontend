// The brand's default carousel template: the browser side of the Backend's
// /api/organic/carousel-template. Every carousel realize paints its slides through it; a brand
// owner, admin or operator sets and clears it (the Backend refuses anyone else with 403).
import {
  type BrandDefaultCarouselTemplate,
  type BrandDefaultCarouselTemplateResponse,
  brandDefaultCarouselTemplateResponseSchema,
  type SetBrandDefaultCarouselTemplateRequest,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

const PATH = '/api/organic/carousel-template';

export const carouselTemplateQueryKey = (brandId: string) =>
  ['organic', 'carousel-template', brandId] as const;

export async function fetchDefaultCarouselTemplate(
  brandId: string,
): Promise<BrandDefaultCarouselTemplate | null> {
  const response = await request<BrandDefaultCarouselTemplateResponse>({
    path: `${PATH}?${new URLSearchParams({ brandId })}`,
    schema: brandDefaultCarouselTemplateResponseSchema,
  });
  return response.default;
}

export async function setDefaultCarouselTemplate(
  input: SetBrandDefaultCarouselTemplateRequest,
): Promise<BrandDefaultCarouselTemplate | null> {
  const response = await request<BrandDefaultCarouselTemplateResponse>({
    path: PATH,
    method: 'PUT',
    body: input,
    schema: brandDefaultCarouselTemplateResponseSchema,
  });
  return response.default;
}

export async function clearDefaultCarouselTemplate(brandId: string): Promise<void> {
  await request<BrandDefaultCarouselTemplateResponse>({
    path: `${PATH}?${new URLSearchParams({ brandId })}`,
    method: 'DELETE',
    schema: brandDefaultCarouselTemplateResponseSchema,
  });
}
