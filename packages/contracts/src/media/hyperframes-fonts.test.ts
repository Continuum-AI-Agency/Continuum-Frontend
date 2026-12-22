import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  hyperframesFontFaceKey,
  hyperframesFontFaceSchema,
  readHyperframesFontMetadata,
} from './hyperframes-fonts';

// The Frontend vendors this package without Continuum-Render's fonts; the monorepo copy guards it.
const fontsHere = existsSync(
  new URL('../../../../Continuum-Render/fonts/Inter-Bold.ttf', import.meta.url),
);
const readFont = (url: URL) => (fontsHere ? readFileSync(url) : Buffer.alloc(0));

const bold = readFont(
  new URL('../../../../Continuum-Render/fonts/Inter-Bold.ttf', import.meta.url),
);
const square = readFont(
  new URL(
    '../../../../Continuum-Render/src/fixtures/hyperframes-native/assets/Fixture-Square-Family.ttf',
    import.meta.url,
  ),
);

test.skipIf(!fontsHere)(
  'native font metadata distinguishes real regular and bold faces without filename guesses',
  () => {
    expect(readHyperframesFontMetadata(bold)).toEqual({
      family: 'Inter',
      weight: 700,
      style: 'normal',
      stretch: 'normal',
    });
    expect(readHyperframesFontMetadata(square)).toEqual({
      family: 'Fixture-Square',
      weight: 400,
      style: 'normal',
      stretch: 'normal',
    });
    const sameFamilyBold = readFont(
      new URL(
        '../../../../Continuum-Render/src/fixtures/hyperframes-fonts/Fixture-Square-Bold.ttf',
        import.meta.url,
      ),
    );
    expect(readHyperframesFontMetadata(sameFamilyBold)).toEqual({
      family: 'Fixture-Square',
      weight: 700,
      style: 'normal',
      stretch: 'normal',
    });
    const wrapped = new Uint8Array(bold.length + 18);
    wrapped.set(bold, 9);
    expect(readHyperframesFontMetadata(wrapped.subarray(9, 9 + bold.length))).toEqual(
      readHyperframesFontMetadata(bold),
    );
    const metadata = readHyperframesFontMetadata(bold)!;
    expect(hyperframesFontFaceKey(metadata)).toBe(
      hyperframesFontFaceKey({ ...metadata, family: 'INTER' }),
    );
    expect(hyperframesFontFaceKey(metadata)).not.toBe(
      hyperframesFontFaceKey({ ...metadata, weight: 400 }),
    );
  },
);

test.skipIf(!fontsHere)(
  'font parsing rejects unqualified containers, ranges, color fonts and expanded-name budgets',
  () => {
    for (let length = 0; length < 32; length++)
      expect(readHyperframesFontMetadata(bold.subarray(0, length))).toBeNull();
    for (const tag of [0x774f4632, 0x774f4646, 0x74746366]) {
      const file = Buffer.from(bold);
      file.writeUInt32BE(tag, 0);
      expect(readHyperframesFontMetadata(file)).toBeNull();
    }
    for (const mutate of [
      (file: Buffer) => file.writeUInt16BE(257, 4),
      (file: Buffer) => file.writeUInt32BE(file.length + 1, 20),
      (file: Buffer) => file.writeUInt32BE(file.readUInt32BE(12), 28),
      (file: Buffer) => file.writeUInt32BE(0x66766172, 12),
      (file: Buffer) => file.writeUInt32BE(0x434f4c52, 12),
      (file: Buffer) => {
        for (let index = 0; index < file.readUInt16BE(4); index++) {
          const at = 12 + 16 * index;
          if (file.readUInt32BE(at) === 0x6e616d65) {
            file.writeUInt16BE(65535, file.readUInt32BE(at + 8) + 2);
            return;
          }
        }
        throw Error('Fixture has no name table');
      },
    ]) {
      const file = Buffer.from(bold);
      mutate(file);
      expect(readHyperframesFontMetadata(file)).toBeNull();
    }
  },
);

test.skipIf(!fontsHere)(
  'invalid OS/2 width classes cannot acquire a normal stretch descriptor',
  () => {
    for (const width of [0, 10, 65535]) {
      const file = Buffer.from(bold);
      let changed = false;
      for (let index = 0; index < file.readUInt16BE(4); index++) {
        const at = 12 + 16 * index;
        if (file.readUInt32BE(at) === 0x4f532f32) {
          file.writeUInt16BE(width, file.readUInt32BE(at + 8) + 6);
          changed = true;
          break;
        }
      }
      expect(changed).toBe(true);
      expect(readHyperframesFontMetadata(file)).toBeNull();
    }
  },
);

test.skipIf(!fontsHere)(
  'native face declarations require complete descriptors and concrete family bindings',
  () => {
    const face = { ...readHyperframesFontMetadata(bold)!, sha256: 'a'.repeat(64) };
    expect(hyperframesFontFaceSchema.parse(face)).toEqual(face);
    expect(hyperframesFontFaceSchema.parse({ ...face, family: 'Brand Sans' }).family).toBe(
      'Brand Sans',
    );
    expect(hyperframesFontFaceSchema.safeParse({ ...face, family: 'system-ui' }).success).toBe(
      false,
    );
    expect(
      hyperframesFontFaceSchema.safeParse({ family: face.family, sha256: face.sha256 }).success,
    ).toBe(false);
  },
);
