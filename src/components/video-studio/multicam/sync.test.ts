import { expect, test } from 'bun:test';
import { editorVideoTrackSchema } from '@continuum/contracts';
import { positionAngle, waveformOffset } from './sync';

test('waveform alignment recovers either delay with independent gain and rejects ambiguous audio', () => {
  const master = Array.from({ length: 1000 }, (_, i) => (Math.sin(i * i) + 1) / 2);
  const other = [...Array<number>(45).fill(0), ...master.map((v) => 0.2 + 0.4 * v)];
  expect(waveformOffset(master, other)).toBe(-0.45);
  expect(waveformOffset(other, master)).toBe(0.45);
  const loop = master.map((_, i) => i % 12);
  expect(waveformOffset(loop, loop)).toBeNull();
  expect(
    waveformOffset(
      master,
      master.map(() => 0),
    ),
  ).toBeNull();
  expect(waveformOffset([], [])).toBeNull();
});

test('negative starts trim the retained source and never move a locked angle', () => {
  const camera = editorVideoTrackSchema.parse({
    id: 'angle',
    name: 'Angle',
    order: 1,
    kind: 'video',
    clips: [
      {
        id: 'camera',
        kind: 'video',
        timelineStartSec: 0,
        durationSec: 10,
        sourceInSec: 1,
        source: { sourceType: 'library_asset', assetId: 'asset', renditionId: 'version' },
        transform: { position: { x: 0.5, y: 0.5, unit: 'normalized' } },
      },
    ],
  });
  expect(positionAngle(camera, -0.503, 30)).toMatchObject({
    timelineStartSec: 0,
    sourceInSec: 1.5,
    durationSec: 9.5,
  });
  expect(positionAngle(camera, 0.249, 24)).toMatchObject({
    timelineStartSec: 0.25,
    sourceInSec: 1,
    durationSec: 10,
  });
  expect(positionAngle({ ...camera, locked: true }, 1, 24)).toBeNull();
  expect(positionAngle(camera, -10, 24)).toBeNull();
});
