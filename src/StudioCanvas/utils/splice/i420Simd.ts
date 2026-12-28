import { I420_SIMD_WASM_BASE64 } from './i420SimdWasm';
import type { I420Layout } from './timelineVideoSource';

/** Fraction bits of a weight handed to i420Simd.rs, which rounds it to the 15 it uses. */
export const SIMD_WEIGHT_BITS = 31;
/** The module keeps its stack in the first page; everything here starts on the second. */
const BASE = 65_536;
/** Nine weights, and the pixels after them on a 16-byte boundary. */
const PIXELS = BASE + 64;

type ConvertExport = (
  pixels: number,
  width: number,
  height: number,
  weights: number,
  y: number,
  u: number,
  v: number,
  yStride: number,
) => void;

type PixelOrder = 'RGBA' | 'BGRA';

export type CpuI420 = {
  /** Write the frame here, one pixel per word. */
  pixels: Uint32Array<ArrayBuffer>;
  /** The frame's bytes in `i420Layout` order; the next call reuses the buffer. */
  convert: (order: PixelOrder) => Uint8Array<ArrayBuffer>;
};

/**
 * `rgbToI420` compiled to WebAssembly SIMD, for one frame size. `weightsOf` gives Y's, Cb's and
 * Cr's weights by the byte they read. Null where it cannot run (no SIMD, WebAssembly blocked by
 * the page's policy, a width that is not a multiple of 8): the caller keeps the TypeScript version.
 */
export function createSimdI420(
  layout: I420Layout,
  weightsOf: (order: PixelOrder) => Int32Array,
): CpuI420 | null {
  const { width, height, byteLength, planes } = layout;
  if (width % 8 !== 0 || typeof WebAssembly === 'undefined') return null;
  const pixelBytes = width * height * 4;
  const out = PIXELS + pixelBytes;
  try {
    const memory = new WebAssembly.Memory({ initial: Math.ceil((out + byteLength) / 65_536) });
    const code = Uint8Array.from(atob(I420_SIMD_WASM_BASE64), (char) => char.charCodeAt(0));
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(code), { env: { memory } });
    const convert = exports.convert as ConvertExport;
    const weights = new Int32Array(memory.buffer, BASE, 9);
    const bytes = new Uint8Array(memory.buffer, out, byteLength);
    const [y, u, v] = planes.map((plane) => out + plane.offset);
    return {
      pixels: new Uint32Array(memory.buffer, PIXELS, width * height),
      convert: (order) => {
        weights.set(weightsOf(order));
        convert(PIXELS, width, height, BASE, y, u, v, planes[0].stride);
        return bytes;
      },
    };
  } catch {
    return null;
  }
}