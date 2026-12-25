import { describe, expect, test } from 'bun:test';
import {
  createEditorProjectV2,
  type EditorProjectV2,
  type EditorTransition,
  type EditorVideoClip,
  editorProjectV2Schema,
  type VideoEditorPoolAsset,
} from '@continuum/contracts';
import { primarySegments } from '../editorProjectV2AssemblyModel';
import {
  deleteClipsEdit,
  duplicateClipsEdit,
  finalizeEdit,
  findClip,
  landingSec,
  mainHasGap,
  mainVideoTrack,
  moveClipEdit,
  nudgeClipsEdit,
  pasteClipsEdit,
  placeAssetEdit,
  removeTrackEdit,
  replaceClipEdit,
  retimeTransitionsEdit,
  simulate,
  splitEdit,
  type TimelineEdit,
  trimEdit,
} from './timelineEdits';

type Spec = [id: string, start: number, sec: number, rest?: Partial<EditorVideoClip>];

const videoTrack = (id: string, order: number, clips: Spec[]) => ({
  id,
  name: id,
  kind: 'video',
  order,
  clips: clips.map(([clipId, start, sec, rest]) => ({
    id: clipId,
    kind: 'video',
    name: clipId,
    timelineStartSec: start,
    durationSec: sec,
    source: { sourceType: 'library_asset', assetId: clipId, renditionId: `${clipId}-v1` },
    sourceInSec: 1,
    ...rest,
  })),
});

const music = {
  id: 'music',
  name: 'Music',
  kind: 'audio',
  order: 7,
  clips: [
    {
      id: 'song',
      kind: 'audio',
      timelineStartSec: 0.5,
      durationSec: 30,
      source: { sourceType: 'library_asset', assetId: 'song', renditionId: 'song-v1' },
      sourceInSec: 0,
    },
  ],
};

const join = (from: string, to: string, rest: Partial<EditorTransition> = {}) => ({
  id: `${from}-${to}`,
  trackId: 'v1',
  fromClipId: from,
  toClipId: to,
  transitionType: 'crossfade',
  durationSec: 0.5,
  alignment: 'centered',
  ...rest,
});

const edit = (
  clips: Spec[],
  options: { transitions?: object[]; fps?: [number, number]; v2?: Spec[] } = {},
): EditorProjectV2 => {
  const [numerator, denominator] = options.fps ?? [30, 1];
  return editorProjectV2Schema.parse({
    ...createEditorProjectV2({ projectId: 'p1', title: 'Edit', width: 640, height: 640 }),
    frameRate: { numerator, denominator },
    durationSec: 30.5,
    tracks: [
      videoTrack('v1', 0, clips),
      videoTrack('v2', 1, options.v2 ?? [['inset', 3, 2]]),
      music,
    ],
    transitions: options.transitions ?? [],
  });
};

/** Commits like the workspace does, and proves the export can still read the picture. */
const commit = (project: EditorProjectV2, change: TimelineEdit | null): EditorProjectV2 => {
  if (!change) throw new Error('expected an edit');
  const next = simulate(project, finalizeEdit(project, change).forward);
  primarySegments(next);
  return next;
};

const round = (sec: number) => Math.round(sec * 1e6) / 1e6;
const picture = (project: EditorProjectV2) =>
  (mainVideoTrack(project)?.clips ?? [])
    .toSorted((left, right) => left.timelineStartSec - right.timelineStartSec)
    .map((clip) => [clip.id, round(clip.timelineStartSec), round(clip.durationSec)]);
const otherLanes = (project: EditorProjectV2) =>
  project.tracks.filter((track) => track.id !== 'v1');
const asset = (durationSec: number): VideoEditorPoolAsset => ({
  assetId: 'new',
  versionId: 'new-v1',
  kind: 'video',
  title: 'new',
  durationSec,
  origin: 'project',
});
const gapped = () =>
  edit([
    ['a', 0, 2],
    ['b', 5, 2],
    ['c', 7, 1],
  ]);

describe('free mode', () => {
  test('a clip placed over empty time starts exactly there, on any lane', () => {
    const blank = edit([]);
    const placed = commit(blank, placeAssetEdit(blank, asset(2), { atSec: 4 }, 'free'));
    expect(mainVideoTrack(placed)?.clips[0]?.timelineStartSec).toBe(4);
    const second = commit(placed, placeAssetEdit(placed, asset(1), { atSec: 1 }, 'free'));
    expect(picture(second).map(([, start]) => start)).toEqual([1, 4]);
    const inset = commit(
      placed,
      placeAssetEdit(placed, asset(1), { atSec: 9, trackId: 'v2' }, 'free'),
    );
    expect(inset.tracks[1]?.clips.at(-1)?.timelineStartSec).toBe(9);
    expect(picture(inset)).toEqual(picture(placed));
  });

  test('a clip dropped on another takes the nearest slot that holds it', () => {
    const project = gapped();
    const start = (atSec: number, sec: number) => {
      const next = commit(project, placeAssetEdit(project, asset(sec), { atSec }, 'free'));
      expect(picture(next).filter(([id]) => ['a', 'b', 'c'].includes(String(id)))).toEqual(
        picture(project),
      );
      expect(otherLanes(next)).toEqual(otherLanes(project));
      return mainVideoTrack(next)?.clips.find((clip) => clip.name === 'new')?.timelineStartSec;
    };
    expect(start(1.5, 1)).toBe(2);
    expect(start(4.5, 1)).toBe(4);
    expect(start(2.5, 3)).toBe(2);
    // Four seconds fit nowhere before the end.
    expect(start(2.5, 4)).toBe(8);
  });

  test('moving, lifting and trimming touch one clip; other lanes are identical', () => {
    const project = gapped();
    const moved = commit(project, moveClipEdit(project, 'b', 'v1', 3, 'free'));
    expect(picture(moved)).toEqual([
      ['a', 0, 2],
      ['b', 3, 2],
      ['c', 7, 1],
    ]);
    const lifted = commit(project, deleteClipsEdit(project, ['a'], false, 'free'));
    expect(picture(lifted)).toEqual([
      ['b', 5, 2],
      ['c', 7, 1],
    ]);
    const trimmed = commit(project, trimEdit(project, 'b', 'start', 6, undefined, 'free'));
    expect(picture(trimmed)).toEqual([
      ['a', 0, 2],
      ['b', 6, 1],
      ['c', 7, 1],
    ]);
    const source = findClip(trimmed, 'b')?.clip;
    expect(source && 'sourceInSec' in source && source.sourceInSec).toBe(2);
    for (const next of [moved, lifted, trimmed]) {
      expect(otherLanes(next)).toEqual(otherLanes(project));
      expect(next.durationSec).toBe(30.5);
    }
  });

  test('a clip crosses to V2 and back at authored times, leaving its gap', () => {
    const project = gapped();
    const up = commit(project, moveClipEdit(project, 'b', 'v2', 10, 'free'));
    expect(picture(up)).toEqual([
      ['a', 0, 2],
      ['c', 7, 1],
    ]);
    expect(findClip(up, 'b')?.clip.timelineStartSec).toBe(10);
    const down = commit(up, moveClipEdit(up, 'b', 'v1', 3, 'free'));
    expect(findClip(down, 'b')?.track.id).toBe('v1');
    expect(findClip(down, 'b')?.clip.timelineStartSec).toBe(3);
  });

  test('ripple delete still closes up when asked for', () => {
    const project = gapped();
    expect(picture(commit(project, deleteClipsEdit(project, ['b'], true, 'free')))).toEqual([
      ['a', 0, 2],
      ['c', 5, 1],
    ]);
  });

  test('a group moves as one unit and stops where its main clips fit', () => {
    const project = gapped();
    const ids = ['b', 'c', 'inset'];
    const left = commit(project, nudgeClipsEdit(project, ids, -4, 'free'));
    // Three seconds is all the room there is before "a".
    expect(picture(left)).toEqual([
      ['a', 0, 2],
      ['b', 2, 2],
      ['c', 4, 1],
    ]);
    expect(findClip(left, 'inset')?.clip.timelineStartSec).toBe(0);
    const right = nudgeClipsEdit(project, ids, 1, 'free');
    expect(landingSec(right, 'b')).toBe(6);
    expect(landingSec(right, 'inset')).toBe(4);
  });

  test('paste and duplicate keep the group together in the nearest room', () => {
    const project = gapped();
    const copied = ['b', 'c', 'inset'].map((id) => findClip(project, id)!);
    const pasted = commit(project, pasteClipsEdit(project, copied, 6, 'Paste', 'free'));
    expect(picture(pasted)).toEqual([...picture(project), ...picture(pasted).slice(3)]);
    // The main pair spans three seconds, 2 s after the inset; it lands at 8, the inset at 6.
    expect(
      picture(pasted)
        .slice(3)
        .map(([, start]) => start),
    ).toEqual([8, 10]);
    expect(pasted.tracks[1]?.clips.map((clip) => clip.timelineStartSec)).toEqual([3, 6]);
    const twice = commit(project, duplicateClipsEdit(project, ['a'], 'free'));
    expect(picture(twice).map(([, start]) => start)).toEqual([0, 2, 5, 7]);
  });

  test.each([
    [24, 1],
    [30000, 1001],
    [30, 1],
  ] as [
    number,
    number,
  ][])('at %d/%d fps a drop within half a frame of an edge joins it', (num, den) => {
    const frame = den / num;
    const end = 48 * frame;
    // Off the frame grid, as a clip placed by the agent can be.
    const offGrid = end + 0.4 * frame;
    const project = edit(
      [
        ['a', 0, offGrid],
        ['b', end + 90 * frame, 24 * frame],
      ],
      { fps: [num, den] },
    );
    const joined = commit(project, moveClipEdit(project, 'b', 'v1', end, 'free'));
    expect(findClip(joined, 'b')?.clip.timelineStartSec).toBe(offGrid);
    const apart = commit(project, moveClipEdit(project, 'b', 'v1', end + 2 * frame, 'free'));
    expect(findClip(apart, 'b')!.clip.timelineStartSec / frame).toBeCloseTo(50, 6);
  });

  test('a trim stops at the neighbour and at the source, and undoing it by hand restores the clip', () => {
    const project = edit([
      ['a', 0, 2],
      [
        'b',
        5,
        2,
        {
          sourceInSec: 4,
          fadeInSec: 0.5,
          keyframes: [
            {
              id: 'k',
              property: 'transform.opacity',
              timeSec: 1,
              value: 0.5,
              interpolation: 'linear',
            },
          ],
        } as Partial<EditorVideoClip>,
      ],
      ['c', 8, 1],
    ]);
    const long = commit(project, trimEdit(project, 'b', 'end', 20, 60, 'free'));
    expect(findClip(long, 'b')?.clip.durationSec).toBe(3);
    const early = commit(project, trimEdit(project, 'b', 'start', 0, 60, 'free'));
    expect(findClip(early, 'b')?.clip.timelineStartSec).toBe(2);
    const short = trimEdit(project, 'b', 'end', 20, 6.5, 'free');
    expect(findClip(commit(project, short), 'b')?.clip.durationSec).toBe(2.5);

    const inward = commit(project, trimEdit(project, 'b', 'start', 5.5, 60, 'free'));
    const back = commit(inward, trimEdit(inward, 'b', 'start', 5, 60, 'free'));
    const [before, after] = [project, back].map((from) => findClip(from, 'b')!.clip);
    if (before?.kind !== 'video' || after?.kind !== 'video') throw new Error('not video');
    expect([after.timelineStartSec, after.durationSec, after.sourceInSec]).toEqual([5, 2, 4]);
    expect(after.keyframes).toEqual(before.keyframes);
    expect(after.keyframeOffsetSec ?? 0).toBe(before.keyframeOffsetSec ?? 0);
    expect([after.fadeInSec, after.fadeOutSec]).toEqual([before.fadeInSec, before.fadeOutSec]);
  });

  test('a longer clip is refused when it would run into the next; a shorter one leaves a gap', () => {
    const project = gapped();
    const b = findClip(project, 'b')!.clip;
    expect(() => replaceClipEdit(project, { ...b, durationSec: 3 }, 'Speed', 'free')).toThrow(
      'run into the next one',
    );
    const faster = commit(
      project,
      replaceClipEdit(project, { ...b, durationSec: 1 }, 'Speed', 'free'),
    );
    expect(picture(faster)).toEqual([
      ['a', 0, 2],
      ['b', 5, 1],
      ['c', 7, 1],
    ]);
  });
});

describe('transitions in free mode', () => {
  const joined = () =>
    edit(
      [
        ['a', 0, 2],
        ['b', 1.5, 2],
        ['c', 3, 2],
        ['d', 8, 1],
      ],
      { transitions: [join('a', 'b'), join('b', 'c')] },
    );
  const ids = (project: EditorProjectV2) => project.transitions.map((value) => value.id);

  test('parting a pair drops only its transition; a gap elsewhere leaves joins alone', () => {
    const project = joined();
    const away = commit(project, moveClipEdit(project, 'c', 'v1', 6, 'free'));
    expect(ids(away)).toEqual(['a-b']);
    expect(findClip(away, 'b')?.clip.timelineStartSec).toBe(1.5);
    const elsewhere = commit(project, moveClipEdit(project, 'd', 'v1', 12, 'free'));
    expect(ids(elsewhere)).toEqual(['a-b', 'b-c']);
    expect(elsewhere.transitions).toEqual(project.transitions);
  });

  test('a joined pair dragged together stays joined', () => {
    const project = joined();
    const moved = commit(project, nudgeClipsEdit(project, ['a', 'b', 'c'], 1, 'free'));
    expect(ids(moved)).toEqual(['a-b', 'b-c']);
    expect(picture(moved).map(([, start]) => start)).toEqual([1, 2.5, 4, 8]);
  });

  test('trimming a crossfaded edge clears the overlap and its transition, never half of it', () => {
    const project = joined();
    const short = commit(project, trimEdit(project, 'b', 'end', 3.3, 60, 'free'));
    expect(ids(short)).toEqual(['a-b']);
    expect(picture(short)[1]).toEqual(['b', 1.5, 1.5]);
    const late = commit(project, trimEdit(project, 'b', 'start', 1.7, 60, 'free'));
    expect(ids(late)).toEqual(['b-c']);
    expect(picture(late)[1]).toEqual(['b', 2, 1.5]);
    expect(trimEdit(project, 'b', 'end', 4, 60, 'free')).toBeNull();
    expect(trimEdit(project, 'b', 'start', 1, 60, 'free')).toBeNull();
  });

  test('adding and removing a crossfade moves only the joined clip', () => {
    const project = edit([
      ['a', 0, 2],
      ['b', 2, 2],
      ['c', 6, 1],
    ]);
    const transition = join('a', 'b') as EditorTransition;
    const change = [{ commandType: 'upsert_transition' as const, transition }];
    const added = commit(
      project,
      retimeTransitionsEdit(project, 'Add transition', change, [transition], 'free'),
    );
    expect(picture(added)).toEqual([
      ['a', 0, 2],
      ['b', 1.5, 2],
      ['c', 6, 1],
    ]);
    const removal = [{ commandType: 'remove_transition' as const, transitionId: transition.id }];
    const removed = commit(added, retimeTransitionsEdit(added, 'Delete', removal, [], 'free'));
    expect(picture(removed)).toEqual(picture(project));
    const across = join('b', 'c') as EditorTransition;
    expect(() =>
      retimeTransitionsEdit(
        project,
        'Add transition',
        [{ commandType: 'upsert_transition', transition: across }],
        [across],
        'free',
      ),
    ).toThrow('Close the gap');
  });
});

describe('magnetic mode keeps authored gaps', () => {
  const starts = (project: EditorProjectV2) => picture(project).map(([id, start]) => [id, start]);

  test('trim, delete, insert and speed close up without eating a gap', () => {
    const project = gapped();
    expect(mainHasGap(project)).toBe(true);
    const trimmed = commit(project, trimEdit(project, 'a', 'end', 1));
    expect(starts(trimmed)).toEqual([
      ['a', 0],
      ['b', 4],
      ['c', 6],
    ]);
    // The inset cut to the picture follows it; music under the cut does not.
    expect(findClip(trimmed, 'inset')?.clip.timelineStartSec).toBe(2);
    expect(findClip(trimmed, 'song')?.clip).toEqual(findClip(project, 'song')?.clip);
    expect(starts(commit(project, deleteClipsEdit(project, ['b'], false)))).toEqual([
      ['a', 0],
      ['c', 5],
    ]);
    const inserted = commit(project, placeAssetEdit(project, asset(1), { atSec: 3 }));
    expect(picture(inserted).map(([, start]) => start)).toEqual([0, 2, 6, 8]);
    const b = findClip(project, 'b')!.clip;
    const slower = commit(project, replaceClipEdit(project, { ...b, durationSec: 4 }));
    expect(starts(slower).at(-1)).toEqual(['c', 9]);
  });

  test('a reorder keeps the gap in its place, and a small drag changes nothing', () => {
    const project = gapped();
    expect(moveClipEdit(project, 'b', 'v1', 4.8)).toBeNull();
    const swapped = commit(project, moveClipEdit(project, 'c', 'v1', 4));
    expect(starts(swapped)).toEqual([
      ['a', 0],
      ['c', 2],
      ['b', 6],
    ]);
  });

  test('a crossfade and a gap survive a trim before them', () => {
    const project = edit(
      [
        ['a', 0, 2],
        ['b', 1.5, 2],
        ['c', 5, 1],
      ],
      { transitions: [join('a', 'b')] },
    );
    const next = commit(project, trimEdit(project, 'a', 'start', 0.5));
    expect(starts(next)).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 4.5],
    ]);
    expect(next.transitions).toEqual(project.transitions);
  });
});

describe('locks', () => {
  const locked = (id: string) =>
    edit(
      (
        [
          ['a', 0, 2],
          ['b', 2, 2],
          ['c', 4, 2],
        ] as Spec[]
      ).map(([clipId, start, sec]) => [clipId, start, sec, { locked: clipId === id }]),
    );

  test.each(['magnetic', 'free'] as const)('a locked clip is never edited in %s mode', (mode) => {
    const project = locked('b');
    expect(moveClipEdit(project, 'b', 'v1', 9, mode)).toBeNull();
    expect(moveClipEdit(project, 'b', 'v2', 9, mode)).toBeNull();
    expect(trimEdit(project, 'b', 'end', 3, 60, mode)).toBeNull();
    expect(splitEdit(project, ['b'], 3)).toBeNull();
    expect(deleteClipsEdit(project, ['b'], false, mode)).toBeNull();
    expect(nudgeClipsEdit(project, ['b'], 1, mode)).toBeNull();
    const trackLocked = {
      ...project,
      tracks: project.tracks.map((track) => ({ ...track, locked: track.id === 'v1' })),
    } as EditorProjectV2;
    expect(moveClipEdit(trackLocked, 'c', 'v1', 9, mode)).toBeNull();
    expect(moveClipEdit(trackLocked, 'inset', 'v1', 9, mode)).toBeNull();
    expect(trimEdit(trackLocked, 'c', 'end', 5, 60, mode)).toBeNull();
    expect(splitEdit(trackLocked, ['c'], 5)).toBeNull();
    expect(deleteClipsEdit(trackLocked, ['c'], false, mode)).toBeNull();
  });

  test('a locked first clip does not block later edits', () => {
    const project = locked('a');
    expect(picture(commit(project, trimEdit(project, 'b', 'end', 3)))).toEqual([
      ['a', 0, 2],
      ['b', 2, 1],
      ['c', 3, 2],
    ]);
  });

  test('magnetic refuses to push a locked clip; free works around it', () => {
    const project = locked('c');
    expect(() => trimEdit(project, 'b', 'end', 3)).toThrow('"c" is locked');
    expect(() => deleteClipsEdit(project, ['a'], false)).toThrow('"c" is locked');
    expect(() => placeAssetEdit(project, asset(1), { atSec: 0 })).toThrow('"c" is locked');
    expect(picture(commit(project, trimEdit(project, 'b', 'end', 3, 60, 'free')))[1]).toEqual([
      'b',
      2,
      1,
    ]);
    const moved = commit(project, moveClipEdit(project, 'a', 'v1', 4.5, 'free'));
    expect(findClip(moved, 'a')?.clip.timelineStartSec).toBe(6);
  });

  test('a locked clip on another lane stays when the picture ripples', () => {
    const base = gapped();
    const project = {
      ...base,
      tracks: base.tracks.map((track) =>
        track.id === 'v2'
          ? { ...track, clips: track.clips.map((clip) => ({ ...clip, locked: true })) }
          : track,
      ),
    } as EditorProjectV2;
    const next = commit(project, deleteClipsEdit(project, ['a'], true));
    expect(findClip(next, 'inset')?.clip.timelineStartSec).toBe(3);
    expect(() => removeTrackEdit(project.tracks[1]!)).toThrow('locked');
    expect(removeTrackEdit(base.tracks[1]!).forward).toHaveLength(1);
  });
});
