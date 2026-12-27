// The timeline export's picture leaves the compositor as an sRGB 2D canvas. Handed to WebCodecs
// as RGB, Chrome converts it to FULL-range BT.709 YUV and tags it so (yuvj420p, transfer sRGB):
// the export then is not the limited-range rec709 H.264 the editor promises, and players and
// platform transcoders that ignore the range flag lift the blacks and dull the whites. Retagging
// the stream would only lie about full-range pixels, so this converts on the GPU instead: each
// composed frame goes through one WebGL2 draw into limited-range BT.709 I420 (Y 16-235,
// Cb/Cr 16-240, 2x2 chroma average) that is read back once and handed to the encoder as YUV,
// labelled bt709 / bt709 / bt709 / limited. The encoder then has nothing to convert. Where WebGL2
// is software (Continuum Render has no GPU) the same sums run directly on the CPU. Without WebGL2
// (or past its size limits) the export keeps the RGB path and says so once.

import { type CpuI420, createSimdI420, SIMD_WEIGHT_BITS } from './i420Simd';

type MediabunnyModule = typeof import('mediabunny');
type VideoEncodingConfig = import('mediabunny').VideoEncodingConfig;
type VideoSample = import('mediabunny').VideoSample;

/** BT.709 luma weights (ITU-R BT.709-6 table 3, item 3.2). */
export const BT709_KR = 0.2126;
export const BT709_KB = 0.0722;
const BT709_KG = 1 - BT709_KR - BT709_KB;

/** What the encoder is told the frames are; and what the export settings call rec709. */
export const LIMITED_BT709: VideoColorSpaceInit = {
  primaries: 'bt709',
  transfer: 'bt709',
  matrix: 'bt709',
  fullRange: false,
};

/** One sRGB pixel (0-255 code values) as 8-bit limited-range BT.709 Y'CbCr. The GPU shader
 *  below computes the same expression; this is its reference. */
export function limitedBt709(r: number, g: number, b: number): [number, number, number] {
  const [y, cb, cr] = limitedBt709Unrounded(r / 255, g / 255, b / 255);
  return [Math.round(y), Math.round(cb), Math.round(cr)];
}

function limitedBt709Unrounded(r: number, g: number, b: number): [number, number, number] {
  const luma = BT709_KR * r + BT709_KG * g + BT709_KB * b;
  return [
    16 + 219 * luma,
    128 + (224 * (b - luma)) / (2 * (1 - BT709_KB)),
    128 + (224 * (r - luma)) / (2 * (1 - BT709_KR)),
  ];
}

export type I420Layout = {
  width: number;
  height: number;
  /** Read-back target: RGBA texels, four packed bytes each. */
  texelWidth: number;
  texelHeight: number;
  byteLength: number;
  planes: [PlaneLayout, PlaneLayout, PlaneLayout];
};

/**
 * Where an I420 frame's planes sit in one RGBA read-back. Luma rows are `texelWidth * 4` bytes;
 * chroma rows are half that, so two chroma rows share one texel row (U rows first, then V). The
 * texel width is kept even so a chroma row starts on a texel. When width is a multiple of 8 the
 * buffer is exactly width x height x 1.5 bytes.
 */
export function i420Layout(width: number, height: number): I420Layout {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2)
    throw new Error(`I420 needs whole dimensions of at least 2, not ${width}x${height}.`);
  if (width % 2 !== 0 || height % 2 !== 0)
    throw new Error(`I420 needs even dimensions, not ${width}x${height}.`);
  const texelWidth = 2 * Math.ceil(width / 8);
  const lumaStride = texelWidth * 4;
  const chromaStride = texelWidth * 2;
  const chromaRows = height / 2;
  const uOffset = lumaStride * height;
  const vOffset = uOffset + chromaStride * chromaRows;
  const texelHeight = height + chromaRows;
  return {
    width,
    height,
    texelWidth,
    texelHeight,
    byteLength: lumaStride * texelHeight,
    planes: [
      { offset: 0, stride: lumaStride },
      { offset: uOffset, stride: chromaStride },
      { offset: vOffset, stride: chromaStride },
    ],
  };
}

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const glFloat = (value: number): string => {
  const text = String(value);
  return text.includes('.') || text.includes('e') ? text : `${text}.0`;
};

/** Writes the read-back of `i420Layout`: texel (x, y) holds four consecutive I420 bytes. */
export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D frame;
uniform ivec2 size;
uniform int texelWidth;
out vec4 outBytes;
const vec3 KY = vec3(${glFloat(BT709_KR)}, ${glFloat(BT709_KG)}, ${glFloat(BT709_KB)});
const float CB_SCALE = ${glFloat(224 / (2 * (1 - BT709_KB)))};
const float CR_SCALE = ${glFloat(224 / (2 * (1 - BT709_KR)))};
vec3 rgbAt(int x, int y) {
  return texelFetch(frame, ivec2(x, y), 0).rgb;
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  int width = size.x;
  int height = size.y;
  vec4 bytes = vec4(0.0);
  if (at.y < height) {
    for (int k = 0; k < 4; k++) {
      int x = at.x * 4 + k;
      if (x < width) bytes[k] = (16.0 + 219.0 * dot(rgbAt(x, at.y), KY)) / 255.0;
    }
  } else {
    int chromaWidth = width / 2;
    int chromaRows = height / 2;
    int halfTexels = texelWidth / 2;
    int side = at.x >= halfTexels ? 1 : 0;
    int row = (at.y - height) * 2 + side;
    bool isV = row >= chromaRows;
    int cy = isV ? row - chromaRows : row;
    if (cy < chromaRows) {
      for (int k = 0; k < 4; k++) {
        int cx = (at.x - side * halfTexels) * 4 + k;
        if (cx >= chromaWidth) continue;
        vec3 rgb = 0.25 * (rgbAt(2 * cx, 2 * cy) + rgbAt(2 * cx + 1, 2 * cy)
          + rgbAt(2 * cx, 2 * cy + 1) + rgbAt(2 * cx + 1, 2 * cy + 1));
        float luma = dot(rgb, KY);
        float value = isV ? 128.0 + CR_SCALE * (rgb.r - luma) : 128.0 + CB_SCALE * (rgb.b - luma);
        bytes[k] = value / 255.0;
      }
    }
  }
  outBytes = bytes;
}`;

export type Converter = {
  /** The frame's I420 bytes in `i420Layout` order; the buffer is reused by the next call. */
  convert: (frame: VideoSample) => Uint8Array | Promise<Uint8Array>;
  dispose: () => void;
};

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL2 could not create a shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(`I420 shader did not compile: ${gl.getShaderInfoLog(shader) ?? 'no log'}`);
  return shader;
}

/** Fraction bits of the sums below: the largest, 240, still fits a signed 32-bit integer. */
const FRACTION_BITS = 20;
const ONE = 1 << FRACTION_BITS;
/** Half rounds; the bit more keeps an exact half going up after the tables' own rounding. */
const HALF = ONE / 2 + 2;
/** A 2x2 block adds up to 4 x 255. */
const BLOCK_STEPS = 4 * 255 + 1;
/** One step of a channel (or of a block's total of it) in a sum, in `SIMD_WEIGHT_BITS` bits. */
const stepWeight = (steps: number, weight: number): number =>
  Math.round((weight * 2 ** SIMD_WEIGHT_BITS) / (steps - 1));
/** What one channel adds to a sum, at each value it takes. i420Simd.rs works out the same numbers. */
const channelTable = (steps: number, weight: number): Int32Array => {
  const step = stepWeight(steps, weight);
  return Int32Array.from({ length: steps }, (_, value) =>
    Math.round((value * step) / 2 ** (SIMD_WEIGHT_BITS - FRACTION_BITS)),
  );
};
type PerChannel<T> = [r: T, g: T, b: T];
type ChannelTables = PerChannel<Int32Array>;
const cbScale = 224 / (2 * (1 - BT709_KB));
const crScale = 224 / (2 * (1 - BT709_KR));
/** Each sum's red, green and blue weights. */
const Y_WEIGHTS: PerChannel<number> = [219 * BT709_KR, 219 * BT709_KG, 219 * BT709_KB];
const CB_WEIGHTS: PerChannel<number> = [
  -cbScale * BT709_KR,
  -cbScale * BT709_KG,
  cbScale * (1 - BT709_KB),
];
const CR_WEIGHTS: PerChannel<number> = [
  crScale * (1 - BT709_KR),
  -crScale * BT709_KG,
  -crScale * BT709_KB,
];
/** In the order of a pixel's bytes: low, middle, high. */
const byByte = <T>([r, g, b]: PerChannel<T>, order: 'RGBA' | 'BGRA'): PerChannel<T> =>
  order === 'RGBA' ? [r, g, b] : [b, g, r];
/** What i420Simd.rs is handed for a pixel order: Y's, Cb's and Cr's step weights. */
export const simdWeights = (order: 'RGBA' | 'BGRA'): Int32Array =>
  Int32Array.from([
    ...byByte(Y_WEIGHTS, order).map((weight) => stepWeight(256, weight)),
    ...byByte(CB_WEIGHTS, order).map((weight) => stepWeight(BLOCK_STEPS, weight)),
    ...byByte(CR_WEIGHTS, order).map((weight) => stepWeight(BLOCK_STEPS, weight)),
  ]);
let tables: { y: ChannelTables; cb: ChannelTables; cr: ChannelTables } | undefined;
function colourTables() {
  const of = (steps: number, [r, g, b]: PerChannel<number>): ChannelTables => [
    channelTable(steps, r),
    channelTable(steps, g),
    channelTable(steps, b),
  ];
  tables ??= {
    y: of(256, Y_WEIGHTS),
    cb: of(BLOCK_STEPS, CB_WEIGHTS),
    cr: of(BLOCK_STEPS, CR_WEIGHTS),
  };
  return tables;
}

/**
 * The shader's work on the CPU: `pixels` holds one pixel per word, red in the low byte (RGBA) or
 * blue (BGRA), and `out` gets the bytes of `i420Layout`. Two rows at a time, because a chroma
 * sample covers both.
 */
export function rgbToI420(
  pixels: Uint32Array,
  order: 'RGBA' | 'BGRA',
  layout: I420Layout,
  out: Uint8Array,
): void {
  const { width, height } = layout;
  const [yPlane, uPlane, vPlane] = layout.planes;
  const { y, cb, cr } = colourTables();
  const [y0, y1, y2] = byByte(y, order);
  const [cb0, cb1, cb2] = byByte(cb, order);
  const [cr0, cr1, cr2] = byByte(cr, order);
  const luma = 16 * ONE + HALF;
  const chroma = 128 * ONE + HALF;
  for (let row = 0; row < height; row += 2) {
    const top = row * width;
    const yTop = yPlane.offset + row * yPlane.stride;
    const yBottom = yTop + yPlane.stride;
    const uRow = uPlane.offset + (row / 2) * uPlane.stride;
    const vRow = vPlane.offset + (row / 2) * vPlane.stride;
    for (let x = 0; x < width; x += 2) {
      const a = pixels[top + x];
      const b = pixels[top + x + 1];
      const c = pixels[top + width + x];
      const d = pixels[top + width + x + 1];
      out[yTop + x] =
        (luma + y0[a & 255] + y1[(a >>> 8) & 255] + y2[(a >>> 16) & 255]) >> FRACTION_BITS;
      out[yTop + x + 1] =
        (luma + y0[b & 255] + y1[(b >>> 8) & 255] + y2[(b >>> 16) & 255]) >> FRACTION_BITS;
      out[yBottom + x] =
        (luma + y0[c & 255] + y1[(c >>> 8) & 255] + y2[(c >>> 16) & 255]) >> FRACTION_BITS;
      out[yBottom + x + 1] =
        (luma + y0[d & 255] + y1[(d >>> 8) & 255] + y2[(d >>> 16) & 255]) >> FRACTION_BITS;
      // The outer channels add up side by side: four bytes stay inside each one's 16 bits.
      const outer = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff);
      const low = outer & 0xffff;
      const high = outer >>> 16;
      const middle = ((a >>> 8) & 255) + ((b >>> 8) & 255) + ((c >>> 8) & 255) + ((d >>> 8) & 255);
      out[uRow + x / 2] = (chroma + cb0[low] + cb1[middle] + cb2[high]) >> FRACTION_BITS;
      out[vRow + x / 2] = (chroma + cr0[low] + cr1[middle] + cr2[high]) >> FRACTION_BITS;
    }
  }
}

/** Chrome's stand-in for a missing GPU: it runs the shader on the CPU, one pixel at a time. */
const SOFTWARE_GL = /swiftshader/i;

/** `rgbToI420` with buffers of its own, in the shape `createSimdI420` has. */
export function tableConverter(layout: I420Layout): CpuI420 {
  const pixels = new Uint32Array(layout.width * layout.height);
  const bytes = new Uint8Array(layout.byteLength);
  return {
    pixels,
    convert: (order) => {
      rgbToI420(pixels, order, layout, bytes);
      return bytes;
    },
  };
}

/** The converter for a browser whose WebGL2 is itself software: the same picture for less work. */
function createCpuConverter(layout: I420Layout): Converter {
  const { pixels, convert } = createSimdI420(layout, simdWeights) ?? tableConverter(layout);
  return {
    async convert(frame) {
      // Chrome keeps a canvas frame as BGRA; asking for its own order is a plain copy.
      const order = frame.format === 'BGRA' ? 'BGRA' : 'RGBA';
      await frame.copyTo(pixels, order === frame.format ? {} : { format: order });
      return convert(order);
    },
    dispose: () => undefined,
  };
}

/** The RGB → limited BT.709 I420 converter, or the reason there is none. */
function createConverter(layout: I420Layout): Converter | string {
  if (typeof OffscreenCanvas === 'undefined') return 'OffscreenCanvas is unavailable';
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) return 'WebGL2 is unavailable';
  const driver = gl.getExtension('WEBGL_debug_renderer_info');
  if (driver && SOFTWARE_GL.test(String(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL)))) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return createCpuConverter(layout);
  }
  const limit = Math.min(
    gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
  );
  const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
  if (
    Math.max(layout.width, layout.height, layout.texelHeight) > limit ||
    layout.texelWidth > viewport[0] ||
    layout.texelHeight > viewport[1]
  ) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return `${layout.width}x${layout.height} exceeds this GPU's WebGL2 limits`;
  }

  const program = gl.createProgram();
  const texture = gl.createTexture();
  const renderbuffer = gl.createRenderbuffer();
  const framebuffer = gl.createFramebuffer();
  if (!program || !texture || !renderbuffer || !framebuffer)
    return 'WebGL2 could not allocate the converter';
  try {
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(`I420 program did not link: ${gl.getProgramInfoLog(program) ?? 'no log'}`);
  } catch (error) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return error instanceof Error ? error.message : String(error);
  }
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'frame'), 0);
  gl.uniform2i(gl.getUniformLocation(program, 'size'), layout.width, layout.height);
  gl.uniform1i(gl.getUniformLocation(program, 'texelWidth'), layout.texelWidth);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // The canvas's own sRGB code values, top row first, transparent areas over black (what the
  // RGB encoder path does with alpha).
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);

  gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, layout.texelWidth, layout.texelHeight);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, renderbuffer);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return 'WebGL2 cannot render the I420 read-back';
  }
  gl.viewport(0, 0, layout.texelWidth, layout.texelHeight);
  gl.disable(gl.BLEND);
  gl.disable(gl.DITHER);

  // One read-back buffer for the whole export: VideoSample copies it on construction.
  const bytes = new Uint8Array(layout.byteLength);
  return {
    convert(frame) {
      // The canvas snapshot Mediabunny took for this frame (or its VideoFrame): both upload.
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        frame.toCanvasImageSource(),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, layout.texelWidth, layout.texelHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      // A lost context reads back zeros: a black export must fail, not ship.
      if (gl.isContextLost()) throw new Error('The GPU context was lost during the export.');
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error(`I420 conversion failed (WebGL error ${error}).`);
      return bytes;
    },
    dispose() {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteRenderbuffer(renderbuffer);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export type TimelineVideoEncoding = {
  /** Hand to `new CanvasSource(canvas, config)`. */
  config: VideoEncodingConfig;
  /** `'limited-bt709'` when frames reach the encoder as limited-range I420; `'rgb'` when they
   *  reach it as the canvas (the browser picks the range), with the reason. */
  path: 'limited-bt709' | 'rgb';
  reason?: string;
  dispose: () => void;
};

let warnedRgbFallback = false;

/**
 * The CanvasSource encoding config for a `width` x `height` export, with its frames converted to
 * limited-range BT.709 I420 on the GPU when the browser can. `dispose` once the export is done.
 */
export function timelineVideoEncoding(
  mb: MediabunnyModule,
  base: VideoEncodingConfig,
  width: number,
  height: number,
  converterFactory: (layout: I420Layout) => Converter | string = createConverter,
): TimelineVideoEncoding {
  const layout = i420Layout(width, height);
  const converter = converterFactory(layout);
  if (typeof converter === 'string') {
    if (!warnedRgbFallback) {
      warnedRgbFallback = true;
      console.warn(
        `[timeline export] ${converter}: frames go to the encoder as RGB, whose range the browser picks.`,
      );
    }
    return { config: base, path: 'rgb', reason: converter, dispose: () => undefined };
  }
  const toI420 = async (sample: VideoSample): Promise<VideoSample> => {
    if (sample.codedWidth !== width || sample.codedHeight !== height)
      throw new Error(
        `Timeline frame is ${sample.codedWidth}x${sample.codedHeight}, the export ${width}x${height}.`,
      );
    const bytes = await converter.convert(sample);
    return new mb.VideoSample(bytes, {
      format: 'I420',
      codedWidth: width,
      codedHeight: height,
      layout: layout.planes,
      colorSpace: LIMITED_BT709,
      timestamp: sample.timestamp,
      duration: sample.duration,
    });
  };
  return {
    config: { ...base, transform: { ...base.transform, process: toI420 } },
    path: 'limited-bt709',
    dispose: () => converter.dispose(),
  };
}
