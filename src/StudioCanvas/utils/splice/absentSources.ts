import type { EditorProjectV2 } from '@continuum/contracts';

// A frame request may leave out the sources that are not on screen at its instant. Each one left
// out gets a stand-in, so the render plan keeps every clip at its authored place, and the
// compositor refuses to draw a stand-in: a source left out by mistake is an error, never a hole.

const ABSENT_SOURCE_TYPE = 'application/x-continuum-absent-source';

export const isAbsentSource = (blob: Blob): boolean => blob.type === ABSENT_SOURCE_TYPE;

/** The words an export uses for the same fault; the Backend sends every source when it reads them. */
export const absentSourceError = (clipId: string): Error =>
  new Error(`Render source for clip "${clipId}" is missing.`);

type FrameInput = {
  sourceId: string;
  sourceAssetId: string;
  sourceRevision: string;
  storage: { bucket: string; path: string };
};

/** `inputs` and their `urls`, with a stand-in for every Library clip that has no input. */
export function withAbsentSources(
  project: EditorProjectV2,
  inputs: FrameInput[],
  urls: Record<string, string>,
): { inputs: FrameInput[]; urls: Record<string, string> } {
  const sent = new Set(inputs.map((input) => input.sourceId));
  const storage = { bucket: '', path: ABSENT_SOURCE_TYPE };
  const standIns = [...project.tracks, ...project.nestedSequences.flatMap(({ tracks }) => tracks)]
    .flatMap((track): FrameInput[] =>
      track.clips.flatMap((clip) =>
        'source' in clip && clip.source.sourceType === 'library_asset' && clip.source.renditionId
          ? [
              {
                sourceId: clip.id,
                sourceAssetId: clip.source.assetId,
                sourceRevision: clip.source.renditionId,
                storage,
              },
            ]
          : [],
      ),
    )
    .filter((input) => !sent.has(input.sourceId));
  if (standIns.length === 0) return { inputs, urls };
  return {
    inputs: [...inputs, ...standIns],
    // The key the plan looks a stored file up by.
    urls: { ...urls, [`${storage.bucket}\n${storage.path}`]: `data:${ABSENT_SOURCE_TYPE},` },
  };
}
