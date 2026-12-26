/**
 * An OffscreenCanvas that holds real bytes, for tests that compare pictures.
 *
 * Covers what the tone path uses: `drawImage` with a destination size (nearest pixel),
 * `getImageData` and `putImageData`. It proves which bytes go where. It does not model a
 * browser's smoothing, premultiplication or colour management.
 */
export class FakeCanvas {
  static created: FakeCanvas[] = [];
  /** Pixels read back through `getImageData`, per canvas. */
  readPixels = 0;
  readonly data: Uint8ClampedArray;
  /** Everything drawn onto this canvas, in order. */
  readonly drawn: FakeCanvas[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
    FakeCanvas.created.push(this);
  }

  close() {}

  /** The composition's placed pixels are not modelled, only which images were placed. */
  async convertToBlob() {
    return new Blob(['png']);
  }

  getContext() {
    return {
      imageSmoothingQuality: 'low',
      save: () => undefined,
      restore: () => undefined,
      translate: () => undefined,
      rotate: () => undefined,
      scale: () => undefined,
      clearRect: () => this.data.fill(0),
      drawImage: (source: FakeCanvas, x: number, y: number, width: number, height: number) => {
        this.drawn.push(source);
        // Placed by its anchor under a transform: recorded above, not rasterised.
        if (x < 0 || y < 0 || width > this.width || height > this.height) return;
        for (let row = 0; row < height; row += 1)
          for (let column = 0; column < width; column += 1) {
            const sx = Math.floor((column * source.width) / width);
            const sy = Math.floor((row * source.height) / height);
            const from = (sy * source.width + sx) * 4;
            const to = ((y + row) * this.width + x + column) * 4;
            this.data.set(source.data.subarray(from, from + 4), to);
          }
      },
      getImageData: (_x: number, y: number, width: number, height: number) => {
        this.readPixels += width * height;
        const start = y * this.width * 4;
        return { data: this.data.slice(start, start + width * height * 4), width, height };
      },
      putImageData: (image: { data: Uint8ClampedArray }, _x: number, y: number) =>
        this.data.set(image.data, y * this.width * 4),
    };
  }
}

export function fakePhoto(width: number, height: number): FakeCanvas {
  const photo = new FakeCanvas(width, height);
  for (let index = 0; index < photo.data.length; index += 1) photo.data[index] = (index * 37) % 256;
  return photo;
}

/** Install the fake for one test file. Returns the undo. */
export function installFakeCanvas(): () => void {
  const scope = globalThis as unknown as { OffscreenCanvas?: unknown };
  const original = scope.OffscreenCanvas;
  scope.OffscreenCanvas = FakeCanvas;
  FakeCanvas.created = [];
  return () => {
    scope.OffscreenCanvas = original;
  };
}

export const asSource = (canvas: FakeCanvas) => canvas as unknown as CanvasImageSource;
