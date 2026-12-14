import {
  type EditorClip,
  type EditorProjectV2,
  type EditorTrack,
  editorProjectV2Schema,
} from './editor-project-v2';

/** Stable key for a Library asset and its pinned rendition. */
export const otioSourceKey = (assetId: string, versionId: string): string =>
  `${assetId}\n${versionId}`;

const time = (seconds: number, rate: number) => ({
  OTIO_SCHEMA: 'RationalTime.1',
  value: seconds * rate,
  rate,
});
const range = (start: number, duration: number, rate: number) => ({
  OTIO_SCHEMA: 'TimeRange.1',
  start_time: time(start, rate),
  duration: time(duration, rate),
});

/** OTIO tracks are sequential. Split overlapping clips into parallel tracks without changing their times. */
function lanes(clips: readonly EditorClip[]): EditorClip[][] {
  const result: EditorClip[][] = [];
  const ends: number[] = [];
  for (const clip of [...clips].sort(
    (a, b) => a.timelineStartSec - b.timelineStartSec || a.id.localeCompare(b.id),
  )) {
    let lane = ends.findIndex((end) => end <= clip.timelineStartSec);
    if (lane < 0) {
      lane = result.length;
      result.push([]);
      ends.push(0);
    }
    result[lane]?.push(clip);
    ends[lane] = clip.timelineStartSec + clip.durationSec;
  }
  return result.length ? result : [[]];
}

function mediaRef(clip: EditorClip, urls: Readonly<Record<string, string>>) {
  const source = 'source' in clip ? clip.source : null;
  const assetId = source && 'assetId' in source ? source.assetId : undefined;
  const versionId = source && 'renditionId' in source ? source.renditionId : undefined;
  const url = assetId && versionId ? urls[otioSourceKey(assetId, versionId)] : undefined;
  const common = {
    name: clip.name ?? clip.id,
    available_range: null,
    available_image_bounds: null,
    metadata: { continuum: { source } },
  };
  return url
    ? { OTIO_SCHEMA: 'ExternalReference.1', ...common, target_url: url }
    : { OTIO_SCHEMA: 'MissingReference.1', ...common };
}

const gap = (duration: number, rate: number) => ({
  OTIO_SCHEMA: 'Gap.1',
  name: null,
  metadata: {},
  effects: [],
  markers: [],
  enabled: true,
  source_range: range(0, duration, rate),
});

function otioLane(
  track: EditorTrack,
  clips: EditorClip[],
  lane: number,
  project: EditorProjectV2,
  urls: Readonly<Record<string, string>>,
) {
  const rate = project.frameRate.numerator / project.frameRate.denominator;
  const children: unknown[] = [];
  let at = 0;
  for (const clip of clips) {
    if (clip.timelineStartSec > at) children.push(gap(clip.timelineStartSec - at, rate));
    const sourceIn = 'sourceInSec' in clip ? (clip.sourceInSec ?? 0) : 0;
    children.push({
      OTIO_SCHEMA: 'Clip.1',
      name: clip.name ?? clip.id,
      enabled: clip.enabled,
      metadata: { continuum: { clip, trackId: track.id } },
      effects: [],
      markers: [],
      source_range: range(sourceIn, clip.durationSec, rate),
      media_reference: mediaRef(clip, urls),
    });
    at = clip.timelineStartSec + clip.durationSec;
  }
  if (project.durationSec > at) children.push(gap(project.durationSec - at, rate));
  return {
    OTIO_SCHEMA: 'Track.1',
    name: lane ? `${track.name} (${lane + 1})` : track.name,
    kind: track.kind === 'audio' ? 'Audio' : 'Video',
    enabled: track.enabled && (track.kind === 'video' || !track.muted),
    metadata: {
      continuum: {
        trackId: track.id,
        originalKind: track.kind,
        lane,
        muted: track.muted,
        solo: track.solo,
      },
    },
    source_range: null,
    effects: [],
    markers: [],
    children,
  };
}

/** An editable timing projection plus an exact, namespaced source snapshot for unsupported features. */
export function toOtio(
  project: EditorProjectV2,
  urls: Readonly<Record<string, string>> = {},
): string {
  return JSON.stringify(
    {
      OTIO_SCHEMA: 'Timeline.1',
      name: project.title,
      global_start_time: null,
      metadata: {
        continuum: {
          project_snapshot_json: JSON.stringify(project),
          snapshot_schema: 'editor-project-v2',
          pinned_media_urls: urls,
        },
      },
      tracks: {
        OTIO_SCHEMA: 'Stack.1',
        name: 'tracks',
        metadata: {},
        enabled: true,
        source_range: null,
        effects: [],
        markers: [],
        children: [...project.tracks]
          .sort((a, b) => a.order - b.order)
          .flatMap((track) =>
            lanes(track.clips).map((clips, lane) => otioLane(track, clips, lane, project, urls)),
          ),
      },
    },
    null,
    2,
  );
}

/** Restores the captured source project; changes made in an OTIO editor are not imported. */
export function projectFromOtioSnapshot(content: string): EditorProjectV2 {
  const data: unknown = JSON.parse(content);
  if (
    !data ||
    typeof data !== 'object' ||
    !('OTIO_SCHEMA' in data) ||
    data.OTIO_SCHEMA !== 'Timeline.1' ||
    !('metadata' in data)
  )
    throw new Error('Invalid OTIO timeline');
  const metadata = data.metadata;
  if (
    !metadata ||
    typeof metadata !== 'object' ||
    !('continuum' in metadata) ||
    !metadata.continuum ||
    typeof metadata.continuum !== 'object' ||
    !('project_snapshot_json' in metadata.continuum) ||
    typeof metadata.continuum.project_snapshot_json !== 'string'
  )
    throw new Error('Missing Continuum project snapshot');
  return editorProjectV2Schema.parse(JSON.parse(metadata.continuum.project_snapshot_json));
}
