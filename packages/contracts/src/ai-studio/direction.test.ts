import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_DIRECTION_SEQUENCE,
  DIRECTION_MAX_SHOTS,
  directionFrames,
  directionSequenceSchema,
  directionShotRenderSeconds,
  directionTotalSec,
  generatedShots,
  parseDirectionSequence,
  sequenceSoundSettingsSchema,
} from './direction';

const ASSET = '11111111-1111-4111-8111-111111111111';

const issuePaths = (value: unknown) => {
  const parsed = directionSequenceSchema.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path);
};

describe('directionSequenceSchema', () => {
  test('accepts generated and Library shots, and the default sequence', () => {
    const sequence = [
      { id: 'a', durationSec: 1.5, assetId: ASSET, inSec: 0.5 },
      { id: 'b', durationSec: 4, prompt: 'a wave breaking', label: 'Wave' },
    ];
    expect(directionSequenceSchema.safeParse(sequence).success).toBe(true);
    expect(directionSequenceSchema.safeParse(DEFAULT_DIRECTION_SEQUENCE).success).toBe(true);
  });

  test('both or neither of prompt/assetId is refused on that shot', () => {
    expect(issuePaths([{ id: 'a', durationSec: 1, prompt: 'x', assetId: ASSET }])).toEqual([
      [0, 'assetId'],
    ]);
    expect(issuePaths([{ id: 'a', durationSec: 1 }])).toEqual([[0, 'prompt']]);
  });

  test('inSec only rides a Library shot', () => {
    expect(issuePaths([{ id: 'a', durationSec: 1, prompt: 'x', inSec: 1 }])).toEqual([
      [0, 'inSec'],
    ]);
  });

  test('a duplicate id is refused on the later shot', () => {
    const paths = issuePaths([
      { id: 'a', durationSec: 1, prompt: 'x' },
      { id: 'a', durationSec: 1, prompt: 'y' },
    ]);
    expect(paths).toEqual([[1, 'id']]);
  });

  test('field bounds name the shot and field', () => {
    expect(issuePaths([{ id: 'a', durationSec: 31, prompt: 'x' }])).toEqual([[0, 'durationSec']]);
    expect(issuePaths([{ id: 'A b', durationSec: 1, prompt: 'x' }])).toEqual([[0, 'id']]);
  });

  test('unknown keys are refused (strict)', () => {
    expect(issuePaths([{ id: 'a', durationSec: 1, prompt: 'x', speed: 2 }])[0]?.[0]).toBe(0);
  });

  test('the total cap and the shot cap', () => {
    const long = Array.from({ length: 7 }, (_, index) => ({
      id: `s${index}`,
      durationSec: 30,
      prompt: 'x',
    }));
    expect(issuePaths(long)).toEqual([[]]);
    const many = Array.from({ length: DIRECTION_MAX_SHOTS + 1 }, (_, index) => ({
      id: `s${index}`,
      durationSec: 0.25,
      prompt: 'x',
    }));
    expect(directionSequenceSchema.safeParse(many).success).toBe(false);
    expect(directionSequenceSchema.safeParse([]).success).toBe(false);
  });
});

describe('frames and totals', () => {
  test('durations snap to the 30 fps grid', () => {
    expect(directionFrames(1.5)).toBe(45);
    expect(directionFrames(0.75)).toBe(23); // 22.5 rounds half up
    expect(directionFrames(2.2)).toBe(66);
    expect(
      directionTotalSec([{ durationSec: 1.5 }, { durationSec: 0.75 }, { durationSec: 2.2 }]),
    ).toBe(134 / 30);
  });

  test('generatedShots keeps prompt shots in order', () => {
    const sequence = directionSequenceSchema.parse([
      { id: 'a', durationSec: 1, prompt: 'one' },
      { id: 'b', durationSec: 1, assetId: ASSET },
      { id: 'c', durationSec: 1, prompt: 'two' },
    ]);
    expect(generatedShots(sequence).map((shot) => shot.id)).toEqual(['a', 'c']);
  });
});

describe('parseDirectionSequence', () => {
  test('names the shot by id and the field', () => {
    const result = parseDirectionSequence([
      { id: 'intro', durationSec: 1, prompt: 'x' },
      { id: 'cut', durationSec: 40, assetId: ASSET },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems[0]).toStartWith('shot "cut" · durationSec:');
  });

  test('a duplicate id is named by position', () => {
    const result = parseDirectionSequence([
      { id: 'a', durationSec: 1, prompt: 'x' },
      { id: 'a', durationSec: 1, prompt: 'y' },
    ]);
    expect(result.ok ? [] : result.problems).toEqual([
      'shot #2 · id: id "a" is already shot #1; every shot needs its own id',
    ]);
  });
});

describe('directionShotRenderSeconds', () => {
  test('the shortest render that covers the shot', () => {
    expect(directionShotRenderSeconds(3.2, [4, 6, 8])).toBe(4);
    expect(directionShotRenderSeconds(6, [4, 6, 8])).toBe(6);
    expect(directionShotRenderSeconds(9, [4, 6, 8])).toBeUndefined();
    expect(directionShotRenderSeconds(9, [4, 6, 8, 15, 30])).toBe(15);
  });
});

describe('direction transitions', () => {
  const shot = (id: string, durationSec: number, transition?: unknown) => ({
    id,
    durationSec,
    prompt: id,
    ...(transition ? { transition } : {}),
  });

  test('a crossDissolve overlaps the shot before it; a dip keeps the running time', () => {
    const sequence = [
      shot('a', 2, { type: 'fade', durationSec: 0.5 }),
      shot('b', 2, { type: 'crossDissolve', durationSec: 0.5 }),
      shot('c', 2, { type: 'dipWhite', durationSec: 1 }),
    ];
    expect(directionSequenceSchema.safeParse(sequence).success).toBe(true);
    expect(directionTotalSec(directionSequenceSchema.parse(sequence))).toBeCloseTo(5.5, 5);
  });

  test('the first shot cannot dissolve, and no transition runs past half a shot it joins', () => {
    expect(issuePaths([shot('a', 2, { type: 'crossDissolve', durationSec: 0.5 })])).toEqual([
      [0, 'transition'],
    ]);
    const parsed = parseDirectionSequence([
      shot('a', 0.5),
      shot('b', 4, { type: 'crossDissolve', durationSec: 1 }),
    ]);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problems[0]).toContain('half of shot "a"');
  });
});

describe('sequenceSoundSettingsSchema', () => {
  test("defaults a bed to -12 dB over the shots' own sound", () => {
    expect(sequenceSoundSettingsSchema.parse({})).toEqual({ musicGainDb: -12, clipAudio: 'keep' });
    expect(sequenceSoundSettingsSchema.safeParse({ clipAudio: 'duck' }).success).toBe(false);
  });
});
