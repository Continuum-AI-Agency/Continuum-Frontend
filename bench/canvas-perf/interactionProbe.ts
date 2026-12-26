// Call from a Recorder bench on a disposable, prepared Organic Canvas in pan mode.
// Supply an empty pane point, a draggable .react-flow__node, its grip, and the
// assembly and return buttons. Keep 180px free to the right. Use a bound cut
// starting with 6s of untrimmed 1x video, no markers/effects, timeline at x=0.
// These are per-run acceptance checks. Compare variants only through Strobe.
import type { Locator, Page } from '@playwright/test';
import type { BenchRecorder } from '../../e2e/support/benchRecorder';

type Point = { x: number; y: number };
type Controls = {
  empty: Point;
  viewport: Locator;
  node: Locator;
  grip: Locator;
  open: Locator;
  back: Locator;
};

async function movement(page: Page, target: Locator, start: Point) {
  await page.mouse.move(start.x, start.y);
  const monitor = await target.evaluateHandle((element) => {
    const samples: number[] = [];
    let previous = 0;
    let last = element.style.transform;
    let frame = requestAnimationFrame(tick);
    function tick(time: number) {
      if (last !== element.style.transform) {
        last = element.style.transform;
        if (previous) samples.push(time - previous);
        previous = time;
      }
      frame = requestAnimationFrame(tick);
    }
    return () => {
      cancelAnimationFrame(frame);
      return samples;
    };
  });
  try {
    await page.mouse.down();
    await page.mouse.move(start.x + 160, start.y, { steps: 80 });
    await page.mouse.move(start.x, start.y, { steps: 80 });
    return await monitor.evaluate((stop) => stop());
  } finally {
    await page.mouse.up();
    await monitor.dispose();
  }
}

async function warmOpen(open: Locator) {
  const clock = await open.evaluateHandle((button) => {
    return {
      result: new Promise<number>((resolve) => {
        button.addEventListener(
          'click',
          (event) => {
            const start = event.timeStamp;
            function tick() {
              const root = document.querySelector('section[data-canvas-editor]');
              if (performance.now() - start > 5000) return resolve(-1);
              if (
                root?.querySelector('[data-testid="edit-stage"]')?.getClientRects().length &&
                root.querySelector('[data-timeline-ruler]')?.getClientRects().length
              )
                return resolve(performance.now() - start);
              requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
          },
          { once: true, capture: true },
        );
      }),
    };
  });
  await open.click();
  const ms = await clock.evaluate((sample) => sample.result);
  await clock.dispose();
  return ms;
}

async function scrub(page: Page, ruler: Locator) {
  const box = await ruler.boundingBox();
  if (!box) throw new Error('Missing timeline ruler');
  const y = box.y + 8;
  await page.mouse.move(box.x + 1, y);
  await page.mouse.down();
  const samples: number[] = [];
  try {
    for (let i = 1; i <= 20; i++) {
      const offset = i * 15;
      const clock = await ruler.evaluateHandle((element, px) => {
        const root = element.closest('section[data-canvas-editor]');
        const video = Array.from(
          root?.querySelectorAll<HTMLVideoElement>('[data-testid="edit-stage"] video') ?? [],
        ).find((v) => v.readyState >= 2 && v.paused && Number(getComputedStyle(v).opacity) > 0);
        const line = root?.querySelector<HTMLElement>('[data-playhead]');
        if (!line || !video) throw new Error('Need a paused, loaded main video and playhead');
        return {
          result: new Promise<number>((resolve) => {
            let id = 0;
            const controller = new AbortController();
            const timeout = setTimeout(() => {
              controller.abort();
              video.cancelVideoFrameCallback(id);
              resolve(-1);
            }, 3000);
            window.addEventListener(
              'pointermove',
              (event) => {
                const start = event.timeStamp;
                const landed: VideoFrameRequestCallback = (now, info) => {
                  if (Math.abs(info.mediaTime - px / 60) > 0.06) {
                    id = video.requestVideoFrameCallback(landed);
                    return;
                  }
                  const checkLine = () => {
                    if (controller.signal.aborted) return;
                    if (!(Math.abs(parseFloat(line.style.left) - px) <= 1)) {
                      requestAnimationFrame(checkLine);
                      return;
                    }
                    clearTimeout(timeout);
                    resolve(Math.max(performance.now(), now, info.expectedDisplayTime) - start);
                  };
                  checkLine();
                };
                id = video.requestVideoFrameCallback(landed);
              },
              { once: true, capture: true, signal: controller.signal },
            );
          }),
        };
      }, offset);
      await page.mouse.move(box.x + offset, y);
      const ms = await clock.evaluate((sample) => sample.result);
      await clock.dispose();
      if (ms <= 0) throw new Error('Scrub did not present the requested frame and playhead');
      samples.push(ms);
    }
  } finally {
    await page.mouse.up();
  }
  return samples;
}

export async function recordCanvasInteractions(
  page: Page,
  recorder: BenchRecorder,
  controls: Controls,
) {
  const { empty, viewport, node, grip, open, back } = controls;
  function grade(name: string, samples: number[], limit: number, minimum: number, percentile = 95) {
    const value = samples.toSorted((a, b) => a - b)[
      Math.ceil((samples.length * percentile) / 100) - 1
    ];
    const ok = samples.length >= minimum && value !== undefined && value > 0 && value < limit;
    recorder.record(
      name,
      ok ? 'PASS' : 'FAIL',
      JSON.stringify({
        count: samples.length,
        percentile,
        measuredMs: value ?? null,
        limitMs: limit,
      }),
    );
  }
  await recorder.step('Exercise Canvas and bound editor', async () => {
    grade('Pan frame interval', await movement(page, viewport, empty), 16.7, 30);
    const box = await grip.boundingBox();
    if (!box) throw new Error('Missing draggable grip');
    grade(
      'Drag frame interval',
      await movement(page, node, { x: box.x + box.width / 2, y: box.y + box.height / 2 }),
      16.7,
      30,
    );
    await open.click();
    const ruler = page.locator('section[data-canvas-editor] [data-timeline-ruler]');
    await ruler.waitFor({ state: 'visible' });
    await back.click();
    await ruler.waitFor({ state: 'detached' });
    grade('Warm editor opening', [await warmOpen(open)], 500, 1, 100);
    await page.waitForFunction(() =>
      Array.from(
        document.querySelectorAll<HTMLVideoElement>(
          'section[data-canvas-editor] [data-testid="edit-stage"] video',
        ),
      ).some(
        (video) =>
          video.paused && video.readyState >= 2 && Number(getComputedStyle(video).opacity) > 0,
      ),
    );
    grade('Scrub to presented frame', await scrub(page, ruler), 50, 20, 100);
  });
}
