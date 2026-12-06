import type { HyperframesAgentAssetRef, HyperframesAgentNodeData } from './hyperframes-agent';

/**
 * What a HyperFrames storyboard was planned from. The canvas stamps it on the node when a
 * person approves the storyboard, and a run (the browser's or the server canvas run's)
 * refuses to render once the node's inputs no longer produce the same key: one function,
 * so the two sides can never disagree about whether an approval is still current.
 */
export const hyperframesStoryboardInputKey = (input: {
  prompt: string;
  assets: HyperframesAgentAssetRef[];
  energy: HyperframesAgentNodeData['energy'] | undefined;
  aspectRatio: HyperframesAgentNodeData['aspectRatio'] | undefined;
  durationSeconds: number | undefined;
}): string =>
  JSON.stringify({
    prompt: input.prompt.trim(),
    assets: input.assets.map(
      ({ assetId, assetVersionId, kind, purpose, elementId, elementUseIntent }) => ({
        assetId,
        assetVersionId,
        kind,
        purpose,
        elementId,
        elementUseIntent,
      }),
    ),
    energy: input.energy,
    aspectRatio: input.aspectRatio,
    durationSeconds: input.durationSeconds,
  });
