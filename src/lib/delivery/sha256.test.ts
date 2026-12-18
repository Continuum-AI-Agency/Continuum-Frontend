import { describe, expect, test } from 'bun:test';
import { Sha256, sha256OfBlob } from './sha256';

const webCrypto = async (bytes: Uint8Array) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

const bytesOf = (length: number, seed = 7) =>
  Uint8Array.from({ length }, (_, index) => (index * 31 + seed * 17) % 251);

describe('Sha256', () => {
  test('answers the FIPS 180-2 vectors', () => {
    const text = (value: string) => new Sha256().update(new TextEncoder().encode(value)).hex();
    expect(text('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(text('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(text('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  test('is the same hash whatever the input is split into, at every padding edge', async () => {
    for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 4097]) {
      const bytes = bytesOf(length);
      const split = new Sha256();
      for (let offset = 0; offset < length; offset += 37)
        split.update(bytes.subarray(offset, offset + 37));
      expect(split.hex()).toBe(await webCrypto(bytes));
    }
  });
});

describe('sha256OfBlob', () => {
  test('streams a file in chunks to the digest WebCrypto gives for the whole of it', async () => {
    // Over one chunk (8 MiB) so a chunk boundary falls inside the file.
    const bytes = bytesOf(8 * 1024 * 1024 + 4099, 3);
    const progress: number[] = [];
    const digest = await sha256OfBlob(new File([bytes], 'master.mov'), {
      onProgress: (fraction) => progress.push(fraction),
    });
    expect(digest).toBe(await webCrypto(bytes));
    expect(progress).toHaveLength(2);
    expect(progress.at(-1)).toBe(1);
  });

  test('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      sha256OfBlob(new File([bytesOf(10)], 'x.bin'), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});
