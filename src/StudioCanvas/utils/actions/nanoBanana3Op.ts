import {
  actionDef,
  NANO_BANANA_3_ACTION_ROUTE,
  type NanoBanana3ActionOutput,
  nanoBanana3ActionCall,
  nanoBanana3ActionResponseSchema,
} from '@continuum/contracts';
import { getApiBaseUrl } from '@/lib/api/config';
import { getBrowserAccessToken } from '@/lib/auth/getBrowserAccessToken';
import { useStudioStore } from '../../stores/useStudioStore';
import type { NodeOutput } from '../../types/execution';
import { ensureNodeAssetRef } from '../nodeAssetRef';
import type { ResolvedActionInput, RunActionArgs } from './runAction';

/**
 * The Nano Banana 3 actions (Upscale, Split into Layers, Cut Out, Edit with Mask, Layered
 * SVG, perception maps, Remove Background on its Nano Banana 3 engine). ORCHESTRATED like
 * Remove Background: the Backend holds the Gemini key, runs the same executor an agent's
 * headless run uses, registers every output in the Library and returns them in order.
 */
export interface NanoBanana3OpDeps {
  resolveBrandId?: () => string | null;
  getToken?: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  ensureAssetRef?: typeof ensureNodeAssetRef;
}

// A layer split or an 8K upscale takes minutes; the Backend's own ceiling is 330 s.
const REQUEST_TIMEOUT_MS = 6 * 60 * 1_000;

async function libraryPin(
  input: ResolvedActionInput | undefined,
  brandId: string,
  deps: NanoBanana3OpDeps,
): Promise<{ assetId: string; versionId?: string } | undefined> {
  if (!input) return undefined;
  if (input.assetId) return { assetId: input.assetId, versionId: input.assetVersionId };
  if (!input.sourceNodeId) return undefined;
  const ref = await (deps.ensureAssetRef ?? ensureNodeAssetRef)({
    nodeId: input.sourceNodeId,
    brandId,
    kind: 'image',
  });
  return ref ?? undefined;
}

const imageOf = (output: NanoBanana3ActionOutput): NodeOutput => ({
  type: 'image',
  mimeType: output.mimeType,
  role: output.role,
  url: output.signedUrl ?? undefined,
  storagePath: output.storagePath,
  storageBucket: output.bucket,
  assetId: output.assetId,
  assetVersionId: output.versionId,
});

export async function runNanoBanana3ActionOp(
  args: RunActionArgs,
  config: Record<string, unknown>,
  deps: NanoBanana3OpDeps = {},
): Promise<NodeOutput> {
  const brandId = (deps.resolveBrandId ?? (() => useStudioStore.getState().brandId))();
  if (!brandId) throw new Error('Select a brand before running a Nano Banana 3 action');
  const input = (handle: string) => args.inputs.find((entry) => entry.handle === handle);
  const call = nanoBanana3ActionCall(args.actionId, config, input('prompt-in')?.text);
  if (!call) throw new Error('Invalid Nano Banana 3 action settings.');
  const [source, mask, markup] = await Promise.all([
    libraryPin(input('in'), brandId, deps),
    libraryPin(input('mask-in'), brandId, deps),
    libraryPin(input('markup-in'), brandId, deps),
  ]);
  if (!source && (call.options.task !== 'layered_svg' || input('in') || !call.prompt))
    throw new Error('Connect a Library image, or supply a brief for a layered SVG.');
  if (call.options.task === 'mask_edit' && (!mask || !call.prompt))
    throw new Error('Connect a Library PNG mask and provide an edit prompt.');
  if (input('markup-in') && !markup)
    throw new Error('Save the annotated image to the Library first.');

  const token = await (deps.getToken ?? getBrowserAccessToken)();
  args.onProgress?.(0.05);
  const response = await (deps.fetchImpl ?? fetch)(
    `${getApiBaseUrl()}${NANO_BANANA_3_ACTION_ROUTE}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        brandId,
        actionId: args.actionId,
        config,
        sourceAssetId: source?.assetId,
        sourceVersionId: source?.versionId,
        maskAssetId: mask?.assetId,
        maskVersionId: mask?.versionId,
        markupAssetId: markup?.assetId,
        markupVersionId: markup?.versionId,
        prompt: input('prompt-in')?.text ?? '',
      }),
      signal: args.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: unknown } | null)?.error;
    throw new Error(
      typeof message === 'string' ? message : `Nano Banana 3 failed (${response.status})`,
    );
  }
  const { outputs } = nanoBanana3ActionResponseSchema.parse(body);
  args.onProgress?.(1);

  if (actionDef(args.actionId)?.outputsCollection || call.options.task === 'layered_svg') {
    return { type: 'collection', itemType: 'image', items: outputs.map(imageOf) };
  }
  return imageOf(outputs[0]);
}
