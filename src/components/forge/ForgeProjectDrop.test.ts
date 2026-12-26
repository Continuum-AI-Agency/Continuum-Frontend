import { describe, expect, it, test } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  FORGE_PROJECT_FILE_MAX_MB,
  type TemplateSourceSummary,
  templateSourceSummarySchema,
} from '@continuum/contracts';

import {
  fileSha256,
  isForgeDesignFile,
  matchDroppedFile,
  partitionForgeProjectFiles,
  uploadRefusal,
} from './ForgeProjectDrop';

function file(name: string): File {
  return new File(['bytes'], name);
}

function source(
  overrides: Partial<TemplateSourceSummary> & { filename?: string },
): TemplateSourceSummary {
  const { filename = 'promo.aep', ...rest } = overrides;
  return templateSourceSummarySchema.parse({
    assetId: crypto.randomUUID(),
    brandId: crypto.randomUUID(),
    versionId: crypto.randomUUID(),
    family: 'after_effects',
    parseState: 'parsed',
    parse: {
      parser: 'py_aep',
      sourceFamily: 'after_effects',
      filename,
      comps: [],
      ratios: [],
      slots: [],
    },
    createdAt: '2026-09-01T00:00:00Z',
    ...rest,
  });
}

describe('partitionForgeProjectFiles', () => {
  it('keeps project packages and loose fonts apart, and refuses the rest', () => {
    const result = partitionForgeProjectFiles([
      file('intro.aep'),
      file('master.AEPX'),
      file('starter.aet'),
      file('collected.zip'),
      file('2f0cf1733d838e005b2ef333cfea82b6.ttf'),
      file('Brand-Bold.OTF'),
      file('preview.mov'),
      file('Invitados.PSD'),
      file('travel.ai'),
      file('spot.blend'),
      file('plan.dwg'),
      file('Plan.DXF'),
      file('example.HTML'),
      file('scene.htm'),
      file('pitch.PPTX'),
      file('brand.potx'),
      file('legacy.ppt'),
      file('notes.docx'),
    ]);

    expect(result.accepted.map((item) => item.name)).toEqual([
      'intro.aep',
      'master.AEPX',
      'starter.aet',
      'collected.zip',
      // A layered Photoshop or Illustrator file becomes a template too (uploaded, then imported).
      'Invitados.PSD',
      'travel.ai',
      // A Blender scene uploads like an .aep; the forge reads its fields.
      'spot.blend',
      // So does a drawing; the Backend decides by its bytes whether it is one.
      'plan.dwg',
      'Plan.DXF',
      'example.HTML',
      'scene.htm',
      'pitch.PPTX',
      'brand.potx',
    ]);
    expect(result.fonts.map((item) => item.name)).toEqual([
      '2f0cf1733d838e005b2ef333cfea82b6.ttf',
      'Brand-Bold.OTF',
    ]);
    expect(result.rejected.map((item) => item.name)).toEqual(['preview.mov', 'legacy.ppt', 'notes.docx']);
  });
});

test('PowerPoint storage refusals explain the native 64 MB ceiling', () => {
  const refusal = uploadRefusal({ name: 'pitch.pptx', sizeBytes: 65 * 1024 * 1024 }, 'upload failed (413)');
  expect(refusal).toContain('64 MB');
});

describe('isForgeDesignFile', () => {
  it('is a layered Photoshop or Illustrator file, by extension, any case', () => {
    expect(isForgeDesignFile('Invitados.psd')).toBe(true);
    expect(isForgeDesignFile('travel.AI')).toBe(true);
    expect(isForgeDesignFile('Invitados.PSD')).toBe(true);
    expect(isForgeDesignFile('promo.aep')).toBe(false);
    expect(isForgeDesignFile('psd.zip')).toBe(false);
  });
});

describe('fileSha256', () => {
  it('is the hex sha256 of the bytes, the digest the upload records', async () => {
    expect(await fileSha256(new File(['zerg rush'], 'a.aep'))).toBe(
      createHash('sha256').update('zerg rush').digest('hex'),
    );
  });

  it('does not buffer a file bigger than the upload ever hashes', async () => {
    const big = new File(['x'], 'big.aep');
    Object.defineProperty(big, 'size', { value: 65 * 1024 * 1024 });
    Object.defineProperty(big, 'arrayBuffer', {
      value: () => Promise.reject(new Error('must not be read')),
    });
    expect(await fileSha256(big)).toBeNull();
  });
});

describe('matchDroppedFile', () => {
  const sha = 'a'.repeat(64);
  const promo = source({ displayName: 'Promo', sourceChecksum: sha, filename: 'promo.aep' });
  const teaser = source({ displayName: 'Teaser', filename: 'teaser.aep' });

  it('the same bytes open the template that holds them, whatever the file is called', () => {
    const match = matchDroppedFile('renamed copy.aep', sha.toUpperCase(), [teaser, promo]);
    expect(match.kind).toBe('same');
    expect(match.kind === 'same' ? match.source.displayName : null).toBe('Promo');
  });

  it('a known file name with different bytes asks about a revision', () => {
    const match = matchDroppedFile('teaser.aep', 'b'.repeat(64), [promo, teaser]);
    expect(match.kind).toBe('named');
    expect(match.kind === 'named' ? match.source.displayName : null).toBe('Teaser');
  });

  it('a drawing keeps no revisions, so its name alone is a new template', () => {
    const plan = { ...source({ filename: 'plan.dwg', sourceChecksum: sha }), family: 'autocad' as const };
    expect(matchDroppedFile('plan.dwg', 'b'.repeat(64), [plan])).toEqual({ kind: 'new' });
    expect(matchDroppedFile('plan.dwg', sha, [plan]).kind).toBe('same');
  });

  it('a source with no recorded checksum never matches on bytes, and an unknown file is new', () => {
    const unrecorded = source({ filename: 'other.aep' });
    expect(matchDroppedFile('new.aep', null, [promo, unrecorded])).toEqual({ kind: 'new' });
    expect(matchDroppedFile('new.aep', 'c'.repeat(64), [unrecorded])).toEqual({ kind: 'new' });
  });
});

describe('uploadRefusal', () => {
  // Over whatever the ceiling is today: the sentence names the contract's own number.
  const overMb = FORGE_PROJECT_FILE_MAX_MB + 50;
  const inyogo = { name: 'inyogo.zip', sizeBytes: overMb * 1024 * 1024 };

  it('names the file, its size and the limit for either form of the refusal', () => {
    const sentence = `inyogo.zip is ${overMb} MB, over the ${FORGE_PROJECT_FILE_MAX_MB} MB upload limit, so it was not uploaded. Ask an admin to raise the limit.`;
    expect(uploadRefusal(inyogo, 'resumable upload creation failed (413)')).toBe(sentence);
    expect(
      uploadRefusal(
        inyogo,
        'Upload to storage failed: The object exceeded the maximum allowed size',
      ),
    ).toBe(sentence);
  });

  it('leaves every other failure as it was', () => {
    expect(uploadRefusal(inyogo, 'resumable upload creation failed (500)')).toBeNull();
    expect(uploadRefusal(inyogo, undefined)).toBeNull();
  });
});
