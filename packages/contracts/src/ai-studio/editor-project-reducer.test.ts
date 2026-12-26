import { describe, expect, test } from 'bun:test';
import {
  applyEditorCommandBatch,
  bindEditorProjectSources,
  createEditorProjectV2,
  type EditorCommandBatch,
  editorClipSourceAt,
  editorProjectSourceSlots,
  editorTextClipSchema,
} from './index';

const user = { actorId: 'user-1', actorType: 'user' as const };
const system = { actorId: 'generation-worker', actorType: 'system' as const };

test('pipeline source binding changes only the pinned source and fingerprint', () => {
  const project = createEditorProjectV2({
    projectId: 'project-bind',
    title: 'Bound creative',
    width: 1080,
    height: 1080,
  });
  const withClip = {
    ...project,
    durationSec: 6,
    tracks: [
      {
        id: 'overlay-track',
        name: 'Overlay',
        kind: 'overlay' as const,
        order: 0,
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        clips: [
          {
            id: 'product-shot',
            name: 'Product',
            kind: 'overlay' as const,
            mediaKind: 'image' as const,
            timelineStartSec: 2,
            durationSec: 4,
            enabled: true,
            locked: false,
            tags: [],
            source: {
              sourceType: 'library_asset' as const,
              assetId: 'old-asset',
              renditionId: 'old-version',
              slotId: 'product',
            },
            transform: {
              position: { x: 0.72, y: 0.31, unit: 'normalized' as const },
              scaleX: 0.4,
              scaleY: 0.4,
              rotationDeg: 8,
              anchorX: 0.5,
              anchorY: 0.5,
              opacity: 1,
            },
            crop: { left: 0, top: 0, right: 0, bottom: 0 },
            blendMode: 'normal' as const,
            effects: [],
            keyframes: [],
          },
        ],
      },
    ],
  };
  const bound = bindEditorProjectSources(withClip, [
    { slotId: 'product', assetId: 'new-asset', versionId: 'new-version' },
  ]);
  const clip = bound.tracks[0]?.clips[0];
  expect(editorProjectSourceSlots(withClip)).toEqual([
    { slotId: 'product', label: 'Product', mediaKind: 'image' },
  ]);
  expect(clip && 'source' in clip ? clip.source : null).toMatchObject({
    assetId: 'new-asset',
    renditionId: 'new-version',
  });
  expect(clip && 'transform' in clip ? clip.transform.position : null).toEqual({
    x: 0.72,
    y: 0.31,
    unit: 'normalized',
  });
  expect(bound.fingerprint).not.toBe(project.fingerprint);
  expect(() =>
    bindEditorProjectSources(withClip, [
      { slotId: 'missing', assetId: 'new-asset', versionId: 'new-version' },
    ]),
  ).toThrow('Unknown editor source slot');
});

const command = (
  project: ReturnType<typeof createEditorProjectV2>,
  value: Omit<
    EditorCommandBatch['commands'][number],
    'commandId' | 'idempotencyKey' | 'expectedRevision' | 'issuedAt' | 'actor'
  >,
  actor = user,
): EditorCommandBatch => ({
  batchId: `batch-${project.revision}-${value.commandType}`,
  projectId: project.projectId,
  sequenceId: project.sequenceId,
  idempotencyKey: `batch-${project.revision}-${value.commandType}`,
  expectedRevision: project.revision,
  expectedFingerprint: project.fingerprint,
  atomic: true,
  issuedAt: '2026-08-01T12:00:00.000Z',
  actor,
  commands: [
    {
      ...value,
      commandId: `command-${project.revision}-${value.commandType}`,
      idempotencyKey: `command-${project.revision}-${value.commandType}`,
      expectedRevision: project.revision,
      issuedAt: '2026-08-01T12:00:00.000Z',
      actor,
    } as EditorCommandBatch['commands'][number],
  ],
});

const commandBatch = (
  project: ReturnType<typeof createEditorProjectV2>,
  values: Array<
    Omit<
      EditorCommandBatch['commands'][number],
      'commandId' | 'idempotencyKey' | 'expectedRevision' | 'issuedAt' | 'actor'
    >
  >,
  actor = user,
): EditorCommandBatch => ({
  batchId: `batch-${project.revision}-timeline`,
  projectId: project.projectId,
  sequenceId: project.sequenceId,
  idempotencyKey: `batch-${project.revision}-timeline`,
  expectedRevision: project.revision,
  expectedFingerprint: project.fingerprint,
  atomic: true,
  issuedAt: '2026-08-01T12:00:00.000Z',
  actor,
  commands: values.map(
    (value, index) =>
      ({
        ...value,
        commandId: `command-${project.revision}-${index}`,
        idempotencyKey: `command-${project.revision}-${index}`,
        expectedRevision: project.revision,
        issuedAt: '2026-08-01T12:00:00.000Z',
        actor,
      }) as EditorCommandBatch['commands'][number],
  ),
});

const videoClip = (input: {
  id: string;
  timelineStartSec: number;
  durationSec: number;
  sourceInSec?: number;
  playbackRate?: number;
  locked?: boolean;
}) => ({
  id: input.id,
  timelineStartSec: input.timelineStartSec,
  durationSec: input.durationSec,
  enabled: true,
  locked: input.locked ?? false,
  tags: [],
  kind: 'video' as const,
  source: {
    sourceType: 'library_asset' as const,
    assetId: `asset-${input.id}`,
    renditionId: `version-${input.id}`,
  },
  sourceInSec: input.sourceInSec ?? 0,
  playbackRate: input.playbackRate ?? 1,
  reverse: false,
  transform: {
    position: { x: 0.5, y: 0.5, unit: 'normalized' as const },
    scaleX: 1,
    scaleY: 1,
    rotationDeg: 0,
    anchorX: 0.5,
    anchorY: 0.5,
    opacity: 1,
  },
  crop: { left: 0, top: 0, right: 0, bottom: 0 },
  blendMode: 'normal' as const,
  audioEnabled: true,
  effects: [],
  keyframes: [],
});

test('multicam switches preserve the master, source offsets and earlier cuts', () => {
  const empty = createEditorProjectV2({
    projectId: 'interview',
    title: 'Concert',
    width: 1920,
    height: 1080,
  });
  const initial = applyEditorCommandBatch(
    empty,
    commandBatch(
      empty,
      ['a', 'b', 'c', 'd'].map((id, order) => ({
        commandType: 'add_track' as const,
        track: {
          id,
          name: id,
          kind: 'video',
          order,
          clips: [videoClip({ id, timelineStartSec: 0, durationSec: 8, sourceInSec: order })],
        },
      })),
    ),
  );
  function cut(project: typeof initial, trackId: string, timeSec: number) {
    const draft = { commandType: 'switch_camera' as const, trackId, timeSec };
    return applyEditorCommandBatch(project, command(project, draft));
  }
  const wide = cut(initial, 'a', 0);
  const close = cut(wide, 'c', 2.001);
  const back = cut(close, 'a', 5);
  expect(back.tracks[0]).toEqual(initial.tracks[0]);
  expect(
    back.tracks[2]?.clips.map((clip) => [
      clip.timelineStartSec,
      clip.durationSec,
      clip.enabled,
      clip.kind === 'video' && clip.sourceInSec,
    ]),
  ).toEqual([
    [0, 2, false, 2],
    [2, 3, true, 4],
    [5, 3, false, 7],
  ]);
  expect(back.durationSec).toBe(8);
  expect(back.tracks.slice(1).every((t) => t.muted)).toBe(true);
  expect(() => cut(back, 'missing', 2)).toThrow();
  expect(() => cut(back, 'd', 8)).toThrow();
  const locked = { ...wide, tracks: wide.tracks.map((t) => ({ ...t, locked: t.id === 'c' })) };
  expect(() => cut(locked, 'c', 1)).toThrow('locked');
  expect(wide.tracks[2]?.clips).toHaveLength(1);
});

const projectWithTimeline = (
  options: { trackLocked?: boolean; clipLocked?: boolean; playbackRate?: number } = {},
) => {
  const hasTransition = !options.trackLocked;
  const project = createEditorProjectV2({
    projectId: 'project-timeline',
    title: 'Editable assembly',
    width: 1920,
    height: 1080,
    now: '2026-08-01T12:00:00.000Z',
  });
  const setupCommands: Parameters<typeof commandBatch>[1] = [
    {
      commandType: 'set_project_metadata',
      durationSec: hasTransition ? 7.5 : 8,
    },
    {
      commandType: 'add_track',
      track: {
        id: 'video-main',
        name: 'Main video',
        order: 0,
        enabled: true,
        locked: options.trackLocked ?? false,
        muted: false,
        solo: false,
        kind: 'video',
        clips: [
          videoClip({
            id: 'clip-left',
            timelineStartSec: 0,
            durationSec: 4,
            sourceInSec: options.playbackRate ? 1 : 0,
            playbackRate: options.playbackRate,
            locked: options.clipLocked,
          }),
          videoClip({
            id: 'clip-right',
            timelineStartSec: hasTransition ? 3.5 : 4,
            durationSec: 4,
          }),
        ],
      },
    },
  ];
  if (!options.trackLocked) {
    setupCommands.push({
      commandType: 'upsert_transition',
      transition: {
        id: 'transition-1',
        trackId: 'video-main',
        fromClipId: 'clip-left',
        toClipId: 'clip-right',
        transitionType: 'crossfade',
        durationSec: 0.5,
        alignment: 'centered',
        parameters: {},
      },
    });
  }
  return applyEditorCommandBatch(project, commandBatch(project, setupCommands));
};

describe('editor project reducer', () => {
  test('stores the storyboard source script in the canonical project', () => {
    const project = createEditorProjectV2({
      projectId: 'project-script',
      title: 'Board',
      width: 1920,
      height: 1080,
      now: '2026-08-01T12:00:00.000Z',
    });
    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'set_production_script',
        sourceScript: 'EXT. RIDGELINE - SUNSET',
      }),
    );
    expect(next.production.sourceScript).toBe('EXT. RIDGELINE - SUNSET');
  });

  test('requires each human gate before advancing generation stages', () => {
    let project = createEditorProjectV2({
      projectId: 'project-1',
      title: 'UGC launch',
      width: 1080,
      height: 1920,
      now: '2026-08-01T12:00:00.000Z',
    });
    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'set_style_contract',
        styleContract: {
          status: 'draft',
          lockedText: 'Warm motivated light, 35mm grain, stable composition.',
          facets: {
            lens: '35mm',
            lighting: 'warm practicals',
            palette: 'amber and navy',
            texture: 'fine grain',
            contrast: 'lifted blacks',
            blocking: 'centered creator',
            atmosphere: 'confident',
          },
          sourceReferenceIds: [],
        },
      }),
    );
    project = applyEditorCommandBatch(
      project,
      command(project, { commandType: 'approve_style_contract' }),
    );
    expect(project.production.workflowStage).toBe('frame_generation');
    expect(project.production.styleContract?.approvedBy?.actorId).toBe('user-1');

    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'upsert_shot',
        shot: {
          id: 'shot-1',
          order: 0,
          title: 'Hook',
          brief: 'Reveal the product.',
          subjectAction: 'The creator raises the product.',
          cameraMove: 'Slow dolly in.',
          inSceneEvent: 'The package catches the key light.',
          targetDurationSec: 4,
          takes: [],
        },
      }),
    );
    project = applyEditorCommandBatch(
      project,
      command(
        project,
        {
          commandType: 'record_take',
          shotId: 'shot-1',
          take: {
            id: 'frame-1',
            kind: 'frame',
            status: 'ready',
            verdict: 'undecided',
            prompt: 'Creator holding the product.',
            model: 'nano-banana-2',
            settings: { imageSize: '1K' },
            asset: { assetId: 'asset-frame', versionId: 'version-frame' },
            createdAt: '2026-08-01T12:01:00.000Z',
            createdBy: system,
          },
        },
        system,
      ),
    );
    project = applyEditorCommandBatch(
      project,
      command(project, { commandType: 'approve_take', shotId: 'shot-1', takeId: 'frame-1' }),
    );
    expect(project.production.shots[0]?.selection.frameTakeId).toBe('frame-1');
    expect(project.production.workflowStage).toBe('motion_generation');

    for (const [id, kind, assetId, versionId] of [
      ['motion-1', 'motion_draft', 'asset-draft', 'version-draft'],
      ['master-1', 'motion_master', 'asset-master', 'version-master'],
    ] as const) {
      project = applyEditorCommandBatch(
        project,
        command(
          project,
          {
            commandType: 'record_take',
            shotId: 'shot-1',
            take: {
              id,
              kind,
              status: 'ready',
              verdict: 'undecided',
              prompt: 'Slow dolly in as the package catches the light.',
              model: 'veo-3.1-fast-generate-preview',
              settings: { resolution: kind === 'motion_master' ? '1080p' : '720p' },
              asset: { assetId, versionId },
              createdAt: '2026-08-01T12:02:00.000Z',
              createdBy: system,
            },
          },
          system,
        ),
      );
      project = applyEditorCommandBatch(
        project,
        command(project, { commandType: 'approve_take', shotId: 'shot-1', takeId: id }),
      );
    }
    expect(project.production.workflowStage).toBe('assembly');
    expect(project.durationSec).toBe(8);
    expect(project.tracks[0]).toMatchObject({
      id: 'production-masters',
      kind: 'video',
      clips: [
        {
          id: 'master:shot-1',
          durationSec: 8,
          source: {
            sourceType: 'library_asset',
            assetId: 'asset-master',
            renditionId: 'version-master',
          },
        },
      ],
    });

    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'trim_clip',
        trackId: 'production-masters',
        clipId: 'master:shot-1',
        timelineStartSec: 1,
        sourceInSec: 2,
        durationSec: 5,
      }),
    );
    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'production-masters',
        clipId: 'master:shot-1',
        splitAtSec: 2,
        rightClipId: 'master:shot-1:outro',
      }),
    );
    project = applyEditorCommandBatch(
      project,
      command(
        project,
        {
          commandType: 'record_take',
          shotId: 'shot-1',
          take: {
            id: 'master-2',
            kind: 'motion_master',
            status: 'ready',
            verdict: 'undecided',
            prompt: 'Replacement approved master.',
            model: 'veo-3.1-fast-generate-preview',
            settings: { resolution: '1080p' },
            asset: { assetId: 'asset-master-2', versionId: 'version-master-2' },
            createdAt: '2026-08-01T12:03:00.000Z',
            createdBy: system,
          },
        },
        system,
      ),
    );
    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'approve_take',
        shotId: 'shot-1',
        takeId: 'master-2',
      }),
    );
    expect(project.tracks[0]?.clips[0]).toMatchObject({
      id: 'master:shot-1',
      timelineStartSec: 1,
      sourceInSec: 2,
      durationSec: 2,
      source: {
        sourceType: 'library_asset',
        assetId: 'asset-master-2',
        renditionId: 'version-master-2',
      },
    });
    expect(project.tracks[0]?.clips[1]).toMatchObject({
      id: 'master:shot-1:outro',
      timelineStartSec: 3,
      sourceInSec: 4,
      durationSec: 3,
      source: {
        sourceType: 'library_asset',
        assetId: 'asset-master-2',
        renditionId: 'version-master-2',
      },
    });
  });

  test('does not let an agent approve a take', () => {
    const project = createEditorProjectV2({
      projectId: 'project-1',
      title: 'UGC launch',
      width: 1080,
      height: 1920,
      now: '2026-08-01T12:00:00.000Z',
    });
    expect(() =>
      command(
        project,
        { commandType: 'approve_take', shotId: 'shot-1', takeId: 'frame-1' },
        { actorId: 'canvas-agent', actorType: 'agent' },
      ),
    ).not.toThrow();
    expect(() =>
      applyEditorCommandBatch(
        project,
        command(
          project,
          { commandType: 'approve_take', shotId: 'shot-1', takeId: 'frame-1' },
          { actorId: 'canvas-agent', actorType: 'agent' },
        ),
      ),
    ).toThrow('user');
  });

  test('deleting a clip removes dependent transitions and derives the remaining duration', () => {
    const project = projectWithTimeline();

    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'remove_clip',
        trackId: 'video-main',
        clipId: 'clip-right',
      }),
    );

    expect(next.tracks[0]?.clips.map((clip) => clip.id)).toEqual(['clip-left']);
    expect(next.transitions).toEqual([]);
    expect(next.durationSec).toBe(4);
  });

  test('fails closed when a trim, split, or deletion targets a missing clip', () => {
    const project = projectWithTimeline();
    const operations = [
      {
        commandType: 'trim_clip' as const,
        trackId: 'video-main',
        clipId: 'missing',
        durationSec: 2,
      },
      {
        commandType: 'split_clip' as const,
        trackId: 'video-main',
        clipId: 'missing',
        splitAtSec: 1,
        rightClipId: 'new-right',
      },
      {
        commandType: 'remove_clip' as const,
        trackId: 'video-main',
        clipId: 'missing',
      },
    ];

    for (const operation of operations) {
      expect(() => applyEditorCommandBatch(project, command(project, operation))).toThrow(
        'was not found',
      );
    }
  });

  test('requires deleteClips before removing a populated track', () => {
    const project = projectWithTimeline();

    expect(() =>
      applyEditorCommandBatch(
        project,
        command(project, {
          commandType: 'remove_track',
          trackId: 'video-main',
          deleteClips: false,
        }),
      ),
    ).toThrow('deleteClips');

    const removed = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'remove_track',
        trackId: 'video-main',
        deleteClips: true,
      }),
    );
    expect(removed.tracks).toEqual([]);
    expect(removed.transitions).toEqual([]);
    expect(removed.durationSec).toBe(0);
  });

  test('video split preserves the authored gain and fade clock on both pieces', () => {
    let project = projectWithTimeline();
    const clip = project.tracks[0]!.clips[0]!;
    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'upsert_clip',
        trackId: 'video-main',
        clip: { ...clip, volume: 0.6, fadeInSec: 3, fadeOutSec: 3 },
      }),
    );
    const split = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip-left',
        splitAtSec: 2,
        rightClipId: 'audio-right',
      }),
    );
    expect(split.tracks[0]!.clips[0]).toMatchObject({
      volume: 0.6,
      fadeInSec: 3,
      fadeOutSec: 3,
      audioFadeClock: { offsetSec: 0, durationSec: 4 },
    });
    expect(split.tracks[0]!.clips[1]).toMatchObject({
      volume: 0.6,
      fadeInSec: 3,
      fadeOutSec: 3,
      audioFadeClock: { offsetSec: 2, durationSec: 4 },
    });
    const old = projectWithTimeline();
    const unchanged = applyEditorCommandBatch(
      old,
      command(old, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip-left',
        splitAtSec: 2,
        rightClipId: 'old-right',
      }),
    );
    for (const part of unchanged.tracks[0]!.clips.slice(0, 2)) {
      expect('volume' in part).toBe(false);
      expect('fadeInSec' in part).toBe(false);
      expect('fadeOutSec' in part).toBe(false);
    }
  });

  test('splits source time and keyframes while keeping the outgoing transition at the real cut', () => {
    let project = projectWithTimeline();
    project = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'set_keyframes',
        trackId: 'video-main',
        clipId: 'clip-left',
        keyframes: [
          {
            id: 'key-left',
            property: 'transform.opacity',
            timeSec: 1,
            value: 0.5,
            interpolation: 'linear',
          },
          {
            id: 'key-right',
            property: 'transform.opacity',
            timeSec: 3,
            value: 1,
            interpolation: 'linear',
          },
        ],
      }),
    );

    const split = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip-left',
        splitAtSec: 2,
        rightClipId: 'clip-middle',
      }),
    );
    const clips = split.tracks[0]?.clips ?? [];

    expect(clips[0]).toMatchObject({ id: 'clip-left', durationSec: 2, sourceInSec: 0 });
    expect(clips[0]?.keyframes).toEqual([
      expect.objectContaining({ id: 'key-left', timeSec: 1 }),
      expect.objectContaining({ id: 'key-right', timeSec: 3 }),
    ]);
    expect(clips[1]).toMatchObject({
      id: 'clip-middle',
      timelineStartSec: 2,
      durationSec: 2,
      sourceInSec: 2,
    });
    expect(clips[1]?.keyframes).toEqual(clips[0]?.keyframes);
    expect(clips[1]?.keyframeOffsetSec).toBe(2);
    expect(split.transitions[0]).toMatchObject({
      fromClipId: 'clip-middle',
      toClipId: 'clip-right',
    });
  });

  test('upserts a keyframe by property and time, keeping the existing id', () => {
    const seeded = projectWithTimeline();
    const project = applyEditorCommandBatch(
      seeded,
      command(seeded, {
        commandType: 'upsert_keyframe',
        trackId: 'video-main',
        clipId: 'clip-left',
        keyframe: {
          id: 'opacity-start',
          property: 'transform.opacity',
          timeSec: 0.5,
          value: 0.2,
          interpolation: 'linear',
        },
      }),
    );
    const keyed = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'upsert_keyframe',
        trackId: 'video-main',
        clipId: 'clip-left',
        keyframe: {
          id: 'opacity-start-again',
          property: 'transform.opacity',
          timeSec: 0.5,
          value: 0.9,
          interpolation: 'spring',
          spring: { bounce: 0.4 },
        },
      }),
    );
    const clip = keyed.tracks[0]?.clips[0];
    expect(clip && 'keyframes' in clip ? clip.keyframes : []).toEqual([
      expect.objectContaining({
        id: 'opacity-start',
        property: 'transform.opacity',
        timeSec: 0.5,
        value: 0.9,
        interpolation: 'spring',
        spring: { bounce: 0.4 },
      }),
    ]);
  });

  test('trim_animation_style stretches compiled keys and set_clip_parent rejects a self-parent', () => {
    const seeded = projectWithTimeline();
    const faded = applyEditorCommandBatch(
      seeded,
      command(seeded, {
        commandType: 'apply_animation_style',
        trackId: 'video-main',
        clipId: 'clip-left',
        styleId: 'fade',
        instanceId: 'fade-1',
        timelineOffsetSec: 0,
        durationSec: 0.4,
      }),
    );
    const trimmed = applyEditorCommandBatch(
      faded,
      command(faded, {
        commandType: 'trim_animation_style',
        trackId: 'video-main',
        clipId: 'clip-left',
        instanceId: 'fade-1',
        startSec: 0,
        endSec: 2,
      }),
    );
    const keys = trimmed.tracks[0]?.clips[0];
    const times =
      keys && 'keyframes' in keys ? keys.keyframes.map((keyframe) => keyframe.timeSec) : [];
    expect(Math.max(...times)).toBeCloseTo(2);
    expect(() =>
      applyEditorCommandBatch(
        trimmed,
        command(trimmed, {
          commandType: 'set_clip_parent',
          trackId: 'video-main',
          clipId: 'clip-left',
          parentClipId: 'clip-left',
        }),
      ),
    ).toThrow('parent itself');
    const parented = applyEditorCommandBatch(
      trimmed,
      command(trimmed, {
        commandType: 'set_clip_parent',
        trackId: 'video-main',
        clipId: 'clip-right',
        parentClipId: 'clip-left',
      }),
    );
    expect(parented.tracks[0]?.clips[1]?.parentClipId).toBe('clip-left');
  });

  test('apply_animation_style compiles a fade onto the clip transform', () => {
    const seeded = projectWithTimeline();
    const next = applyEditorCommandBatch(
      seeded,
      command(seeded, {
        commandType: 'apply_animation_style',
        trackId: 'video-main',
        clipId: 'clip-left',
        styleId: 'fade',
        instanceId: 'fade-1',
        timelineOffsetSec: 0,
        durationSec: 0.4,
      }),
    );
    const clip = next.tracks[0]?.clips[0];
    const keys = clip && 'keyframes' in clip ? clip.keyframes : [];
    expect(keys.map((keyframe) => keyframe.property)).toEqual([
      'transform.opacity',
      'transform.opacity',
    ]);
    expect(keys[0]).toMatchObject({ timeSec: 0, value: 0, interpolation: 'bezier' });
    expect(keys[1]).toMatchObject({ timeSec: 0.4, value: 1 });
  });

  test('remove_keyframes drops the named stops and leaves the rest', () => {
    const seeded = projectWithTimeline();
    const project = applyEditorCommandBatch(
      seeded,
      command(seeded, {
        commandType: 'set_keyframes',
        trackId: 'video-main',
        clipId: 'clip-left',
        keyframes: [
          {
            id: 'keep',
            property: 'transform.opacity',
            timeSec: 0,
            value: 0,
            interpolation: 'linear',
          },
          {
            id: 'drop',
            property: 'transform.opacity',
            timeSec: 1,
            value: 1,
            interpolation: 'linear',
          },
        ],
      }),
    );
    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'remove_keyframes',
        trackId: 'video-main',
        clipId: 'clip-left',
        keyframeIds: ['drop'],
      }),
    );
    const clip = next.tracks[0]?.clips[0];
    expect(
      clip && 'keyframes' in clip ? clip.keyframes.map((keyframe) => keyframe.id) : [],
    ).toEqual(['keep']);
  });

  test('accounts for playback rate when splitting source media', () => {
    const project = projectWithTimeline({ playbackRate: 2 });

    const split = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip-left',
        splitAtSec: 2,
        rightClipId: 'clip-middle',
      }),
    );

    expect(split.tracks[0]?.clips[1]).toMatchObject({
      id: 'clip-middle',
      sourceInSec: 5,
      playbackRate: 2,
    });
  });

  test('rejects changes to locked tracks and clips', () => {
    const lockedTrack = projectWithTimeline({ trackLocked: true });
    const lockedClip = projectWithTimeline({ clipLocked: true });
    const trim = {
      commandType: 'trim_clip' as const,
      trackId: 'video-main',
      clipId: 'clip-left',
      durationSec: 2,
    };

    expect(() => applyEditorCommandBatch(lockedTrack, command(lockedTrack, trim))).toThrow(
      'Track "video-main" is locked',
    );
    expect(() => applyEditorCommandBatch(lockedClip, command(lockedClip, trim))).toThrow(
      'Clip "clip-left" is locked',
    );
  });

  test('records undo as a new revision that restores a prior canonical timeline snapshot', () => {
    const original = projectWithTimeline();
    const edited = applyEditorCommandBatch(
      original,
      command(original, {
        commandType: 'remove_clip',
        trackId: 'video-main',
        clipId: 'clip-right',
      }),
    );

    const restored = applyEditorCommandBatch(
      edited,
      command(edited, {
        commandType: 'restore_timeline_snapshot',
        snapshot: {
          sourceRevision: original.revision,
          sourceFingerprint: original.fingerprint,
          durationSec: original.durationSec,
          tracks: original.tracks,
          transitions: original.transitions,
        },
      } as never),
    );

    expect(restored.revision).toBe(edited.revision + 1);
    expect(restored.tracks).toEqual(original.tracks);
    expect(restored.transitions).toEqual(original.transitions);
    expect(restored.durationSec).toBe(7.5);
    expect(restored.production).toEqual(edited.production);

    expect(() =>
      applyEditorCommandBatch(
        edited,
        command(
          edited,
          {
            commandType: 'restore_timeline_snapshot',
            snapshot: {
              sourceRevision: original.revision,
              sourceFingerprint: original.fingerprint,
              durationSec: original.durationSec,
              tracks: original.tracks,
              transitions: original.transitions,
            },
          },
          { actorId: 'canvas-agent', actorType: 'agent' },
        ),
      ),
    ).toThrow('user');
  });

  test('requires transition geometry to commit atomically with the transition', () => {
    const empty = createEditorProjectV2({
      projectId: 'project-transition-geometry',
      title: 'Transition geometry',
      width: 1920,
      height: 1080,
      now: '2026-08-01T12:00:00.000Z',
    });
    const project = applyEditorCommandBatch(
      empty,
      commandBatch(empty, [
        { commandType: 'set_project_metadata', durationSec: 8 },
        {
          commandType: 'add_track',
          track: {
            id: 'video-main',
            name: 'Main video',
            order: 0,
            enabled: true,
            locked: false,
            muted: false,
            solo: false,
            kind: 'video',
            clips: [
              videoClip({ id: 'left', timelineStartSec: 0, durationSec: 4 }),
              videoClip({ id: 'right', timelineStartSec: 4, durationSec: 4 }),
            ],
          },
        },
      ]),
    );
    const transition = {
      id: 'transition',
      trackId: 'video-main',
      fromClipId: 'left',
      toClipId: 'right',
      transitionType: 'crossfade' as const,
      durationSec: 0.5,
      alignment: 'centered' as const,
      parameters: {},
    };

    expect(() =>
      applyEditorCommandBatch(
        project,
        command(project, { commandType: 'upsert_transition', transition }),
      ),
    ).toThrow('must start at 3.5s');

    const transitioned = applyEditorCommandBatch(
      project,
      commandBatch(project, [
        {
          commandType: 'move_clip',
          clipId: 'right',
          fromTrackId: 'video-main',
          toTrackId: 'video-main',
          timelineStartSec: 3.5,
        },
        { commandType: 'set_project_metadata', durationSec: 7.5 },
        { commandType: 'upsert_transition', transition },
      ]),
    );
    expect(transitioned.durationSec).toBe(7.5);

    const withGap = applyEditorCommandBatch(
      transitioned,
      command(transitioned, {
        commandType: 'upsert_clip',
        trackId: 'video-main',
        clip: videoClip({ id: 'after-gap', timelineStartSec: 9, durationSec: 1 }),
      }),
    );
    expect(withGap.durationSec).toBe(10);
    expect(withGap.transitions).toEqual(transitioned.transitions);

    const withTail = applyEditorCommandBatch(
      transitioned,
      command(transitioned, {
        commandType: 'add_track',
        track: {
          ...transitioned.tracks[0]!,
          kind: 'video',
          order: 1,
          id: 'inset',
          clips: [videoClip({ id: 'inset-video', timelineStartSec: 6, durationSec: 6 })],
        },
      }),
    );
    expect(withTail.durationSec).toBe(12);
    expect(() =>
      applyEditorCommandBatch(
        withTail,
        command(withTail, { commandType: 'set_project_metadata', durationSec: 7.5 }),
      ),
    ).toThrow('Project duration');
    expect(() =>
      applyEditorCommandBatch(
        transitioned,
        command(transitioned, {
          commandType: 'upsert_transition',
          transition: { ...transition, fromClipId: 'right', toClipId: 'left' },
        }),
      ),
    ).toThrow('adjacent');

    expect(() =>
      applyEditorCommandBatch(
        transitioned,
        command(transitioned, { commandType: 'remove_transition', transitionId: 'transition' }),
      ),
    ).toThrow('must start at 4s');

    const removed = applyEditorCommandBatch(
      transitioned,
      commandBatch(transitioned, [
        { commandType: 'remove_transition', transitionId: 'transition' },
        {
          commandType: 'move_clip',
          clipId: 'right',
          fromTrackId: 'video-main',
          toTrackId: 'video-main',
          timelineStartSec: 4,
        },
        { commandType: 'set_project_metadata', durationSec: 8 },
      ]),
    );
    expect(removed.durationSec).toBe(8);
  });

  test('updates track state, typed beat markers, and the sound plan atomically', () => {
    const empty = createEditorProjectV2({
      projectId: 'project-sound',
      title: 'Sound project',
      width: 1920,
      height: 1080,
      now: '2026-09-11T00:00:00.000Z',
    });
    const project = applyEditorCommandBatch(
      empty,
      commandBatch(empty, [
        {
          commandType: 'add_track',
          track: {
            id: 'audio-main',
            name: 'Audio',
            order: 0,
            enabled: true,
            locked: false,
            muted: false,
            solo: false,
            kind: 'audio',
            clips: [],
          },
        },
      ]),
    );
    const next = applyEditorCommandBatch(
      project,
      commandBatch(project, [
        { commandType: 'set_track_state', trackId: 'audio-main', muted: true, solo: true },
        {
          commandType: 'upsert_marker',
          marker: { id: 'beat-1', kind: 'beat', timeSec: 0.5, label: 'Beat 1', beatIndex: 0 },
        },
        {
          commandType: 'set_sound_plan',
          soundPlan: {
            status: 'draft',
            narrationText: 'Read this.',
            voiceId: 'Aoede',
            musicPrompt: 'Sparse percussion',
            negativePrompt: 'No vocals',
            bpm: 120,
            beatOffsetSec: 0.5,
            beatConfidence: 0.9,
            ducking: { enabled: true, reductionDb: -12, attackSec: 0.08, releaseSec: 0.3 },
            takes: [],
          },
        },
      ]),
    );
    expect(next.revision).toBe(project.revision + 1);
    expect(next.tracks[0]).toMatchObject({ muted: true, solo: true });
    expect(next.markers[0]).toMatchObject({ kind: 'beat', beatIndex: 0 });
    expect(next.production.soundPlan).toMatchObject({ bpm: 120, musicPrompt: 'Sparse percussion' });

    const removed = applyEditorCommandBatch(
      next,
      command(next, { commandType: 'remove_marker', markerId: 'beat-1' }),
    );
    expect(removed.markers).toEqual([]);
  });

  test('precompose keeps source clocks, media lanes and locks intact', () => {
    const locked = projectWithTimeline({ trackLocked: true });
    const group = {
      commandType: 'precompose_clips' as const,
      clipIds: ['clip-right'],
      nestedSequenceId: 'sequence-interview',
      instanceClipId: 'interview',
      instanceTrackId: 'groups',
      name: 'Interview',
    };
    expect(() => applyEditorCommandBatch(locked, command(locked, group))).toThrow('locked');
    const joined = projectWithTimeline();
    expect(() => applyEditorCommandBatch(joined, command(joined, group))).toThrow(/transition/i);
    const project = applyEditorCommandBatch(
      locked,
      commandBatch(locked, [
        { commandType: 'set_track_state', trackId: 'video-main', locked: false },
        {
          commandType: 'add_track',
          track: {
            id: 'dialogue',
            name: 'Dialogue',
            order: 1,
            enabled: true,
            muted: false,
            locked: false,
            solo: false,
            kind: 'audio',
            clips: [
              {
                id: 'voice',
                kind: 'audio',
                timelineStartSec: 5,
                durationSec: 2,
                sourceInSec: 7,
                volume: 0.8,
                source: { sourceType: 'library_asset', assetId: 'voice', renditionId: 'voice-v1' },
              },
            ],
          },
        },
      ]),
    );
    const result = applyEditorCommandBatch(
      project,
      command(project, { ...group, clipIds: ['clip-right', 'voice'] }),
    );
    expect(result.tracks[0]?.clips.map((c) => c.id)).toEqual(['clip-left']);
    expect(result.tracks[1]?.clips).toEqual([]);
    expect(result.tracks[2]?.clips[0]).toMatchObject({
      timelineStartSec: 4,
      durationSec: 4,
      audioEnabled: true,
    });
    expect(result.nestedSequences[0]?.tracks).toMatchObject([
      { kind: 'video', clips: [{ id: 'clip-right', timelineStartSec: 0 }] },
      { kind: 'audio', clips: [{ id: 'voice', timelineStartSec: 1, sourceInSec: 7, volume: 0.8 }] },
    ]);
  });

  test('precompose_clips moves overlay clips into a nested sequence and leaves one instance', () => {
    const empty = createEditorProjectV2({
      projectId: 'project-precompose',
      title: 'Precompose',
      width: 1080,
      height: 1920,
      now: '2026-09-11T00:00:00.000Z',
    });
    const seeded = applyEditorCommandBatch(
      empty,
      commandBatch(empty, [
        { commandType: 'set_project_metadata', durationSec: 4 },
        {
          commandType: 'add_track',
          track: {
            id: 'overlays',
            name: 'Overlays',
            order: 0,
            enabled: true,
            locked: false,
            muted: false,
            solo: false,
            kind: 'overlay',
            clips: [
              {
                id: 'logo',
                name: 'Logo',
                kind: 'overlay',
                mediaKind: 'image',
                timelineStartSec: 1,
                durationSec: 2,
                enabled: true,
                locked: false,
                tags: [],
                source: {
                  sourceType: 'library_asset',
                  assetId: 'logo-asset',
                  renditionId: 'logo-v',
                },
                transform: {
                  position: { x: 0.8, y: 0.2, unit: 'normalized' },
                  scaleX: 0.25,
                  scaleY: 0.25,
                  rotationDeg: 0,
                  rotateXDeg: 0,
                  rotateYDeg: 0,
                  perspective: 0,
                  anchorX: 0.5,
                  anchorY: 0.5,
                  opacity: 1,
                },
                crop: { left: 0, top: 0, right: 0, bottom: 0 },
                blendMode: 'normal',
                effects: [],
                keyframes: [
                  {
                    id: 'op-0',
                    property: 'transform.opacity',
                    timeSec: 0.2,
                    value: 0,
                    interpolation: 'linear',
                  },
                  {
                    id: 'op-1',
                    property: 'transform.opacity',
                    timeSec: 1,
                    value: 1,
                    interpolation: 'linear',
                  },
                ],
              },
            ],
          },
        },
      ]),
    );
    const nested = applyEditorCommandBatch(
      seeded,
      command(seeded, {
        commandType: 'precompose_clips',
        clipIds: ['logo'],
        nestedSequenceId: 'nest-endcard',
        instanceClipId: 'nest-instance',
        instanceTrackId: 'precomps',
        name: 'End card',
      }),
    );
    expect(nested.tracks.find((track) => track.kind === 'overlay')?.clips).toEqual([]);
    const instance = nested.tracks.find((track) => track.kind === 'nested_sequence')?.clips[0];
    expect(instance).toMatchObject({
      id: 'nest-instance',
      sequenceId: 'nest-endcard',
      timelineStartSec: 1,
      durationSec: 2,
    });
    const child = nested.nestedSequences[0];
    expect(child?.id).toBe('nest-endcard');
    expect(child?.tracks[0]?.clips[0]).toMatchObject({
      id: 'logo',
      timelineStartSec: 0,
    });
    expect(() =>
      applyEditorCommandBatch(
        nested,
        command(nested, {
          commandType: 'set_nested_sequence',
          sequence: {
            ...child!,
            tracks: [
              {
                id: 'illegal',
                name: 'Nest',
                order: 0,
                enabled: true,
                locked: false,
                muted: false,
                solo: false,
                kind: 'nested_sequence',
                clips: [],
              },
            ],
          },
        }),
      ),
    ).toThrow('cannot contain another nested sequence');
  });
});

test('text split, start trim, end trim and move preserve independent title and keyframe clocks', () => {
  let project = createEditorProjectV2({
    projectId: 'text-clocks',
    title: 'Titles',
    width: 360,
    height: 640,
  });
  project = applyEditorCommandBatch(
    project,
    command(project, {
      commandType: 'add_track',
      track: {
        id: 'titles',
        name: 'Titles',
        kind: 'text',
        order: 0,
        enabled: true,
        locked: false,
        muted: false,
        solo: false,
        clips: [],
      },
    }),
  );
  const title = editorTextClipSchema.parse({
    id: 'title',
    kind: 'text',
    timelineStartSec: 0,
    durationSec: 4,
    text: 'Keep the clock',
    style: { fontFamily: 'Arial', fontSizePx: 64, fontWeight: 700, color: '#ffffff' },
    animationIn: 'typewriter',
    animationOut: 'wipe',
    keyframes: [
      {
        id: 'opacity',
        property: 'transform.opacity',
        timeSec: 3,
        value: 0.5,
        interpolation: 'linear',
      },
    ],
  });
  expect(title.textAnimationClock).toBeUndefined();
  expect(() =>
    editorTextClipSchema.parse({
      ...title,
      textAnimationClock: { offsetSec: Infinity, durationSec: 4 },
    }),
  ).toThrow();
  expect(() =>
    editorTextClipSchema.parse({ ...title, textAnimationClock: { offsetSec: 0, durationSec: 0 } }),
  ).toThrow();
  project = applyEditorCommandBatch(
    project,
    command(project, { commandType: 'upsert_clip', trackId: 'titles', clip: title }),
  );
  project = applyEditorCommandBatch(
    project,
    command(project, {
      commandType: 'split_clip',
      trackId: 'titles',
      clipId: 'title',
      splitAtSec: 2,
      rightClipId: 'right',
    }),
  );
  expect(project.tracks[0]?.clips[0]).toMatchObject({
    textAnimationClock: { offsetSec: 0, durationSec: 4 },
  });
  expect(project.tracks[0]?.clips[1]).toMatchObject({
    textAnimationClock: { offsetSec: 2, durationSec: 4 },
    keyframeOffsetSec: 2,
  });
  project = applyEditorCommandBatch(
    project,
    command(project, {
      commandType: 'trim_clip',
      trackId: 'titles',
      clipId: 'right',
      timelineStartSec: 2.5,
      durationSec: 1,
    }),
  );
  project = applyEditorCommandBatch(
    project,
    command(project, {
      commandType: 'trim_clip',
      trackId: 'titles',
      clipId: 'right',
      durationSec: 0.5,
    }),
  );
  project = applyEditorCommandBatch(
    project,
    command(project, {
      commandType: 'move_clip',
      clipId: 'right',
      fromTrackId: 'titles',
      toTrackId: 'titles',
      timelineStartSec: 0,
    }),
  );
  expect(project.tracks[0]?.clips.find((clip) => clip.id === 'right')).toMatchObject({
    timelineStartSec: 0,
    durationSec: 0.5,
    textAnimationClock: { offsetSec: 2.5, durationSec: 4 },
    keyframeOffsetSec: 2.5,
    keyframes: title.keyframes,
  });
});

describe('reversed and speed-ramped clips through split and trim', () => {
  const ramp = [
    { timeSec: 0, sourceSec: 10, interpolation: 'linear' as const },
    { timeSec: 1, sourceSec: 11, interpolation: 'linear' as const },
    { timeSec: 3, sourceSec: 11.4, interpolation: 'linear' as const },
    { timeSec: 4, sourceSec: 12.4, interpolation: 'linear' as const },
  ];
  const projectWith = (patch: object) => {
    const project = createEditorProjectV2({
      projectId: 'project-retime',
      title: 'Retime',
      width: 1080,
      height: 1920,
      now: '2026-08-01T12:00:00.000Z',
    });
    return applyEditorCommandBatch(
      project,
      commandBatch(project, [
        { commandType: 'set_project_metadata', durationSec: 4 },
        {
          commandType: 'add_track',
          track: {
            id: 'video-main',
            name: 'Main',
            order: 0,
            enabled: true,
            locked: false,
            muted: false,
            solo: false,
            kind: 'video',
            clips: [
              {
                ...videoClip({ id: 'clip', timelineStartSec: 0, durationSec: 4, sourceInSec: 10 }),
                ...patch,
              },
            ],
          },
        },
      ]),
    );
  };
  const clips = (project: ReturnType<typeof projectWith>) =>
    project.tracks.flatMap((track) => track.clips);

  test('splitting a remapped clip leaves two clips that show the same frames as the one', () => {
    const project = projectWith({ timeRemap: ramp });
    const original = clips(project)[0] as Parameters<typeof editorClipSourceAt>[0];
    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip',
        splitAtSec: 2,
        rightClipId: 'clip-b',
      }),
    );
    const [left, right] = clips(next) as unknown as [typeof original, typeof original];
    expect([left.durationSec, right.durationSec]).toEqual([2, 2]);
    for (const local of [0, 0.7, 1.9])
      expect(editorClipSourceAt(left, local)).toBeCloseTo(editorClipSourceAt(original, local), 9);
    for (const local of [0, 0.7, 1.9])
      expect(editorClipSourceAt(right, local)).toBeCloseTo(
        editorClipSourceAt(original, 2 + local),
        9,
      );
  });

  test('splitting a reversed clip puts the earlier source in the later piece', () => {
    const project = projectWith({ reverse: true, sourceInSec: 10, durationSec: 4 });
    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'split_clip',
        trackId: 'video-main',
        clipId: 'clip',
        splitAtSec: 1,
        rightClipId: 'clip-b',
      }),
    );
    const [left, right] = clips(next) as unknown as {
      reverse: boolean;
      sourceInSec: number;
      durationSec: number;
    }[];
    expect([left.reverse, left.sourceInSec, left.durationSec]).toEqual([true, 13, 1]);
    expect([right.reverse, right.sourceInSec, right.durationSec]).toEqual([true, 10, 3]);
  });

  test('trimming a ramped clip keeps the window it shows; growing it is refused', () => {
    const project = projectWith({ timeRemap: ramp });
    const original = clips(project)[0] as Parameters<typeof editorClipSourceAt>[0];
    const next = applyEditorCommandBatch(
      project,
      command(project, {
        commandType: 'trim_clip',
        trackId: 'video-main',
        clipId: 'clip',
        timelineStartSec: 1,
        durationSec: 2,
      }),
    );
    const trimmed = clips(next)[0] as typeof original & { timelineStartSec: number };
    expect(trimmed.timelineStartSec).toBe(1);
    for (const local of [0, 0.5, 1.5, 2])
      expect(editorClipSourceAt(trimmed, local)).toBeCloseTo(
        editorClipSourceAt(original, 1 + local),
        9,
      );
    expect(() =>
      applyEditorCommandBatch(
        project,
        command(project, {
          commandType: 'trim_clip',
          trackId: 'video-main',
          clipId: 'clip',
          durationSec: 6,
        }),
      ),
    ).toThrow('trimmed shorter');
  });

  test('every overlap transition, new ones included, packs the next clip under the previous', () => {
    for (const transitionType of ['blur', 'whip', 'zoom_blur', 'glitch'] as const) {
      const base = createEditorProjectV2({
        projectId: `p-${transitionType}`,
        title: 't',
        width: 1080,
        height: 1920,
        now: '2026-08-01T12:00:00.000Z',
      });
      const built = applyEditorCommandBatch(
        base,
        commandBatch(base, [
          { commandType: 'set_project_metadata', durationSec: 7.5 },
          {
            commandType: 'add_track',
            track: {
              id: 'video-main',
              name: 'Main',
              order: 0,
              enabled: true,
              locked: false,
              muted: false,
              solo: false,
              kind: 'video',
              clips: [
                videoClip({ id: 'a', timelineStartSec: 0, durationSec: 4 }),
                videoClip({ id: 'b', timelineStartSec: 3.5, durationSec: 4 }),
              ],
            },
          },
          {
            commandType: 'upsert_transition',
            transition: {
              id: 't1',
              trackId: 'video-main',
              fromClipId: 'a',
              toClipId: 'b',
              transitionType,
              durationSec: 0.5,
              alignment: 'centered',
              parameters: {},
            },
          },
        ]),
      );
      expect(built.transitions[0].transitionType).toBe(transitionType);
    }
    // flash is a colour ramp on the cut: it does not overlap, so the same geometry is refused.
    const base = createEditorProjectV2({
      projectId: 'p-flash',
      title: 't',
      width: 1080,
      height: 1920,
      now: '2026-08-01T12:00:00.000Z',
    });
    expect(() =>
      applyEditorCommandBatch(
        base,
        commandBatch(base, [
          { commandType: 'set_project_metadata', durationSec: 7.5 },
          {
            commandType: 'add_track',
            track: {
              id: 'video-main',
              name: 'Main',
              order: 0,
              enabled: true,
              locked: false,
              muted: false,
              solo: false,
              kind: 'video',
              clips: [
                videoClip({ id: 'a', timelineStartSec: 0, durationSec: 4 }),
                videoClip({ id: 'b', timelineStartSec: 3.5, durationSec: 4 }),
              ],
            },
          },
          {
            commandType: 'upsert_transition',
            transition: {
              id: 't1',
              trackId: 'video-main',
              fromClipId: 'a',
              toClipId: 'b',
              transitionType: 'flash',
              durationSec: 0.5,
              alignment: 'centered',
              parameters: {},
            },
          },
        ]),
      ),
    ).toThrow('canonical transition geometry');
  });
});
