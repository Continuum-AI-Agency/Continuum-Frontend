import {
  type LottieRenderRequest,
  type LottieRenderResult,
  type LottieTemplateView,
  lottieRenderRequestSchema,
  lottieRenderResultSchema,
  lottieTemplateViewSchema,
} from '@continuum/contracts';
import { request } from '@/lib/api/http';

const path = (assetId: string) => `/api/ai-studio/templates/${encodeURIComponent(assetId)}/lottie`;
export const fetchLottieTemplate = (brandId: string, assetId: string, signal?: AbortSignal) =>
  request<LottieTemplateView>({
    path: `${path(assetId)}?brandId=${encodeURIComponent(brandId)}`,
    schema: lottieTemplateViewSchema,
    signal,
  });
export const renderLottieTemplate = (assetId: string, body: LottieRenderRequest) =>
  request<LottieRenderResult>({
    path: `${path(assetId)}/renders`,
    method: 'POST',
    timeoutMs: 300_000,
    body: lottieRenderRequestSchema.parse(body),
    schema: lottieRenderResultSchema,
  });
