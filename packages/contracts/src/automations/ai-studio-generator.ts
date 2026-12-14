import { z } from 'zod';

/**
 * The generation families AI Studio exposes as SERVER endpoints, which a headless run
 * may reach without the browser canvas engine: `image` is `POST /api/ai-studio/generate`
 * (`nanoGen`) and `video` is `POST /api/ai-studio/generate-video` (`veo-3.1`).
 */
export const automationAiStudioGeneratorSchema = z.enum(['image', 'video']);
export type AutomationAiStudioGenerator = z.infer<typeof automationAiStudioGeneratorSchema>;
