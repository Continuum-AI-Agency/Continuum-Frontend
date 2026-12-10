import { describe, expect, test } from 'bun:test';
import licenceExample from './__fixtures__/unity-licence.example.json';
import parseExample from './__fixtures__/unity-parse.example.json';
import jobExample from './__fixtures__/unity-render-job.example.json';
import { classifyZipEntries, unityProjectRoot } from './asset-formats';
import {
  unityLicenceFileSchema,
  unityLicenceInputSchema,
  unityLicenceStatusSchema,
  unityParseSchema,
  unitySceneRenderJobSchema,
  unitySceneRenderOutcomeSchema,
  unitySceneRenderValueSchema,
} from './unity-scene';

const target = {
  scene: 'Assets/Scenes/Arena.unity',
  object: 'Hero One/Body',
  component: 'UnityEngine.MeshRenderer',
  propertyPath: null,
  materialProperty: '_BaseColor',
  materialIndex: 0,
  fileId: '6024432824983170829',
  prefabInstance: '500',
};

describe('unity scene contracts', () => {
  test('a fileId is an int64, as AuleRender reads it', () => {
    const value = (fileId: string) =>
      unitySceneRenderValueSchema.safeParse({
        key: 'k',
        kind: 'text',
        target: { ...target, fileId },
        value: 'x',
      }).success;
    expect(value('9223372036854775807')).toBe(true);
    expect(value('-9223372036854775808')).toBe(true);
    expect(value('9223372036854775808')).toBe(false);
    expect(value('99999999999999999999')).toBe(false);
  });

  test('a frame is an int32, as the worker reads it', () => {
    const job = structuredClone(jobExample);
    job.output.frameStart = 3_000_000_000;
    job.output.frameEnd = 3_000_000_000;
    expect(unitySceneRenderJobSchema.safeParse(job).success).toBe(false);
  });

  test('the job the Backend signs is the one the worker reads', () => {
    // template-forge test/fixtures/unity/contract/ holds the same file; its worker test parses it.
    const job = unitySceneRenderJobSchema.parse(jobExample);
    expect(job.values.map((v) => v.kind)).toEqual(['color', 'image', 'image']);
    expect(job.deadline).toBe(1_795_004_100);
  });

  test("the forge's parse is the one the Backend reads", () => {
    // template-forge test/fixtures/unity/contract/ holds the same file, and unity-library's test
    // checks it is what the parser writes: a change to the parse output fails one side or the other.
    const parse = unityParseSchema.parse(parseExample);
    expect(parse.sourceFamily).toBe('unity');
    expect(parse.fields.length).toBeGreaterThan(0);
    // Unity's 64-bit object ids arrive as strings, never as numbers JSON would round.
    for (const field of parse.fields) expect(typeof field.target.fileId).toBe('string');
    const numeric = structuredClone(parseExample) as {
      fields: Array<{ target: { fileId: unknown } }>;
    };
    numeric.fields[0]!.target.fileId = Number('6024432824983170947'); // JSON's number: rounded
    expect(unityParseSchema.safeParse(numeric).success).toBe(false);
  });

  test('an image path stays in the project', () => {
    const image = (value: string) =>
      unitySceneRenderValueSchema.safeParse({ key: 'k', kind: 'image', target, value }).success;
    expect(image('Assets/Art/rock 2.png')).toBe(true);
    expect(image('Packages/com.studio.art/x.png')).toBe(true);
    for (const path of [
      'Assets/../../etc/passwd',
      'Assets/./x.png',
      'Assets//x.png',
      'Assets/',
      'Library/x.png',
      'Assets\\..\\x',
    ])
      expect(image(path)).toBe(false);
  });

  test('a Unity project ZIP is told apart from an After Effects package', () => {
    expect(
      unityProjectRoot(['Game/ProjectSettings/ProjectVersion.txt', 'Game/Assets/a.unity']),
    ).toBe('Game/');
    expect(unityProjectRoot(['ProjectSettings/ProjectVersion.txt'])).toBe('');
    expect(unityProjectRoot(['a/b/ProjectSettings/ProjectVersion.txt'])).toBeNull();
    expect(
      classifyZipEntries(['Game/ProjectSettings/ProjectVersion.txt', 'Game/Assets/Art/promo.aep']),
    ).toBe('unity_project');
    expect(classifyZipEntries(['Promo/Promo.aep'])).toBe('aep_package');
  });

  test('the forge parse reads with its 64-bit ids as strings', () => {
    const parse = unityParseSchema.parse({
      parser: 'unity-library@0.2.0',
      sourceFamily: 'unity',
      appVersion: '6000.3.3f1',
      comps: [],
      ratios: [],
      slots: [],
      fonts: [],
      fields: [
        {
          key: 'hero.tint',
          name: 'Hero tint',
          kind: 'color',
          target,
          default: '#CC3333',
          exposed: true,
          origin: 'marked',
        },
      ],
      outputs: [
        {
          id: 'Arena/Main Camera',
          label: 'Square',
          scene: 'Arena',
          scenePath: 'Assets/Scenes/Arena.unity',
          camera: 'Main Camera',
          cameraPath: 'Main Camera',
          width: 1080,
          height: 1080,
          ratio: '1:1',
          mediaType: 'image',
          frameStart: 0,
          frameEnd: 0,
          fps: 30,
          engine: 'urp',
          samples: null,
        },
      ],
      externals: [],
      timings: { library: { ms: 1 } },
    });
    expect(parse.fields[0]?.target.fileId).toBe('6024432824983170829');
    expect(
      unityParseSchema.safeParse({
        ...parse,
        fields: [
          { ...parse.fields[0], target: { ...target, fileId: Number('6024432824983170829') } },
        ],
      }).success,
    ).toBe(false);
  });

  test('a job image is a project path or a download, never both', () => {
    const job = (values: unknown[]) => ({
      template: { url: 'https://b/p.zip', sha256: '0'.repeat(64) },
      unityVersion: '6000.3.3f1',
      output: {
        id: 'Arena/Main Camera',
        scenePath: 'Assets/Scenes/Arena.unity',
        cameraPath: 'Main Camera',
        width: 640,
        height: 480,
        frameStart: 0,
        frameEnd: 0,
        fps: 30,
        mediaType: 'image',
      },
      values,
      upload: { putUrl: 'https://b/o.png', contentType: 'image/png' },
    });
    const image = { key: 'sprite', kind: 'image', target };
    expect(
      unitySceneRenderJobSchema.safeParse(job([{ ...image, value: 'Assets/x.png' }])).success,
    ).toBe(true);
    expect(
      unitySceneRenderJobSchema.safeParse(
        job([{ ...image, assetUrl: 'https://b/l.png', fileName: 'l.png' }]),
      ).success,
    ).toBe(true);
    expect(
      unitySceneRenderJobSchema.safeParse(job([{ ...image, value: '/etc/passwd' }])).success,
    ).toBe(false);
    expect(
      unitySceneRenderJobSchema.safeParse(
        job([{ ...image, value: 'Assets/x.png', assetUrl: 'https://b/l.png', fileName: 'l.png' }]),
      ).success,
    ).toBe(false);
    // The scene the Editor opens, and every URL the worker fetches, are checked here as well.
    const fits = (edit: (j: ReturnType<typeof job>) => void) => {
      const j = job([]);
      edit(j);
      return unitySceneRenderJobSchema.safeParse(j).success;
    };
    expect(fits((j) => Object.assign(j, { deadline: 1_800_000_000 }))).toBe(true);
    for (const scenePath of ['Assets/../../etc/passwd', 'Assets/Arena.prefab', '/tmp/A.unity'])
      expect(fits((j) => (j.output.scenePath = scenePath))).toBe(false);
    expect(fits((j) => (j.output.cameraPath = 'Rig\nMain'))).toBe(false);
    expect(fits((j) => (j.template.url = 'http://169.254.169.254/p.zip'))).toBe(false);
    expect(
      unitySceneRenderJobSchema.safeParse(
        job([{ ...image, assetUrl: 'http://metadata.google.internal/x', fileName: 'l.png' }]),
      ).success,
    ).toBe(false);
  });

  test("the worker's outcome reads", () => {
    const outcome = unitySceneRenderOutcomeSchema.parse({
      ok: true,
      result: {
        output: {
          contentType: 'image/png',
          bytes: 20001,
          width: 640,
          height: 480,
          frames: 1,
          durationSec: null,
        },
        unityVersion: '6000.3.3f1',
        timings: { download: 83, render: 104653, total: 104942 },
        warnings: [],
      },
    });
    expect(outcome.ok).toBe(true);
  });

  test("a brand's Unity licence: written once, never read back, served to one task", () => {
    const brandId = '00000000-0000-4000-8000-000000000001';
    const input = unityLicenceInputSchema.parse({
      brandId,
      username: ' render@example.test ',
      password: 'p',
    });
    expect(input).toEqual({ brandId, username: 'render@example.test', password: 'p', seats: 1 });
    // Anything printable is a password, spaces and accents included.
    expect(
      unityLicenceInputSchema.parse({ brandId, username: 'a@b.test', password: ' pä ss\u00a0' })
        .password,
    ).toBe(' pä ss\u00a0');
    for (const bad of [
      { username: 'not an email' },
      { password: '' },
      { password: 'line\nbreak' },
      // C1 controls too, as the worker refuses them (`char::is_control`).
      { password: 'next\u0085line' },
      { password: 'del\u007f' },
      { serial: 'no spaces allowed' },
      { seats: 9 },
      { extra: true },
    ]) {
      expect(
        unityLicenceInputSchema.safeParse({ brandId, username: 'a@b.test', password: 'p', ...bad })
          .success,
      ).toBe(false);
    }
    // The status has no place for the password or the serial.
    const status = unityLicenceStatusSchema.parse({
      connected: true,
      username: 'render@example.test',
      hasSerial: true,
      seats: 1,
      status: 'invalid',
      lastError: 'Invalid Credential',
      updatedAt: '2026-11-18T00:00:00Z',
      password: 'dropped',
    });
    expect('password' in status).toBe(false);
    // The worker's own test reads the same file (template-forge test/fixtures/unity/contract).
    expect(unityLicenceFileSchema.parse(licenceExample).serial).toBe('SC-ABCD-1234-EFGH-5678-IJKL');
    expect(unityLicenceFileSchema.safeParse({ ...licenceExample, extra: 1 }).success).toBe(false);
  });
});
