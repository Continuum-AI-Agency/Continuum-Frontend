import { expect, test } from 'bun:test';
import {
  createEditorProjectV2,
  type EditorProjectV2,
  type EditorTransition,
  type EditorVideoClip,
  editorProjectV2Schema,
} from '@continuum/contracts';
import { primarySegments, videoLayout } from '../editorProjectV2AssemblyModel';

type ClipSpec = { id: string; start: number; sec: number } & Partial<EditorVideoClip>;

const projectWith = (
  clips: ClipSpec[],
  options: { durationSec?: number; transition?: Partial<EditorTransition> } = {},
): EditorProjectV2 =>
  editorProjectV2Schema.parse({
    ...createEditorProjectV2({ projectId: 'p1', title: 'Edit', width: 640, height: 640 }),
    durationSec: options.durationSec ?? Math.max(0, ...clips.map((clip) => clip.start + clip.sec)),
    tracks: [
      {
        id: 'v1',
        name: 'V1',
        kind: 'video',
        order: 0,
        clips: clips.map(({ id, start, sec, ...rest }) => ({
          id,
          kind: 'video',
          name: id,
          timelineStartSec: start,
          durationSec: sec,
          source: { sourceType: 'library_asset', assetId: id, renditionId: `${id}-v1` },
          sourceInSec: 0,
          ...rest,
        })),
      },
    ],
    transitions: options.transition
      ? [
          {
            id: 't1',
            trackId: 'v1',
            fromClipId: 'a',
            toClipId: 'b',
            transitionType: 'crossfade',
            durationSec: 0.5,
            alignment: 'centered',
            ...options.transition,
          },
        ]
      : [],
  });

const read = (project: EditorProjectV2) =>
  primarySegments(project).map((segment) => [
    segment.kind === 'clip' ? segment.clip.id : 'gap',
    segment.startSec,
    segment.durationSec,
    ...(segment.kind === 'clip' && segment.overlapSec ? [segment.overlapSec] : []),
  ]);

test('leading, middle and tail gaps are named between authored clips', () => {
  const project = projectWith(
    [
      { id: 'b', start: 5, sec: 2 },
      { id: 'a', start: 1, sec: 2 },
    ],
    { durationSec: 9 },
  );
  expect(read(project)).toEqual([
    ['gap', 0, 1],
    ['a', 1, 2],
    ['gap', 3, 2],
    ['b', 5, 2],
    ['gap', 7, 2],
  ]);
  expect(videoLayout(project, 10).clips.map((clip) => [clip.item.id, clip.leftPx])).toEqual([
    ['a', 10],
    ['b', 50],
  ]);
  expect(videoLayout(project, 10).totalSec).toBe(7);
});

test('a packed sequence has no gaps, and sub-millisecond drift is not one', () => {
  expect(
    read(
      projectWith([
        { id: 'a', start: 0, sec: 2 },
        { id: 'b', start: 2.0005, sec: 1 },
      ]),
    ),
  ).toEqual([
    ['a', 0, 2],
    ['b', 2.0005, 1],
  ]);
});

test('no picture is one gap as long as the project, and an empty project has no segments', () => {
  expect(read(projectWith([], { durationSec: 4 }))).toEqual([['gap', 0, 4]]);
  expect(read(projectWith([]))).toEqual([]);
});

test('a disabled clip leaves its time empty', () => {
  expect(
    read(
      projectWith([
        { id: 'a', start: 0, sec: 2 },
        { id: 'off', start: 2, sec: 1, enabled: false },
        { id: 'b', start: 3, sec: 1 },
      ]),
    ),
  ).toEqual([
    ['a', 0, 2],
    ['gap', 2, 1],
    ['b', 3, 1],
  ]);
});

test('a crossfade overlaps its pair, and a gap elsewhere leaves it alone', () => {
  const project = projectWith(
    [
      { id: 'a', start: 0, sec: 2 },
      { id: 'b', start: 1.5, sec: 2 },
      { id: 'c', start: 6, sec: 1 },
    ],
    { transition: {} },
  );
  expect(read(project)).toEqual([
    ['a', 0, 2],
    ['b', 1.5, 2, 0.5],
    ['gap', 3.5, 2.5],
    ['c', 6, 1],
  ]);
});

test('refuses a parted join, an unexplained overlap and a project shorter than its picture', () => {
  const pair = (start: number, transition?: Partial<EditorTransition>) =>
    projectWith(
      [
        { id: 'a', start: 0, sec: 2 },
        { id: 'b', start, sec: 2 },
      ],
      { transition },
    );
  expect(() => primarySegments(pair(3, {}))).toThrow('canonical sequence requires 1.5s');
  expect(() => primarySegments(pair(2.5, { transitionType: 'flash' }))).toThrow('requires 2s');
  expect(() => primarySegments(pair(1.5))).toThrow('canonical sequence requires 2s');
  expect(() => primarySegments({ ...pair(2), durationSec: 3 })).toThrow('Project duration 3s');
});
