// Nothing on the canvas jumps (speed lever 4): a module reading again is laid out with the last
// answer it drew, and the skeleton a fresh Now opens on is the seeds' own cells, laid out by the
// canvas's solver and grid. Neutral fixtures only.

import { afterEach, describe, expect, it } from 'bun:test';
import { LIVE_DEFAULT_NOW_TYPES, type LiveModule } from '@continuum/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { liveCatalogSize } from '@/lib/live/catalogIndex';
import en from '../../../../messages/dashboard/en.json';
import { contentSizeOf } from '../forms/size';
import { solveLiveStream } from '../layout/solver';
import { liveModule, moduleId } from '../shell/__fixtures__/canvas';
import { layoutModulesOf } from './LiveCanvasView';
import { NowSkeleton, seededNowSkeleton } from './NowPanel';

afterEach(cleanup);

const pending = (module: LiveModule): LiveModule => ({
  ...module,
  envelope: { status: 'pending', source: { surface: 'http' } },
});
const streamOf = (modules: LiveModule[]) =>
  solveLiveStream(
    modules,
    modules.map((module) => module.id),
    contentSizeOf,
  );

describe('layoutModulesOf', () => {
  // The headline, a strip of figures (drawn in flow once it has its answer), a table.
  const headline = liveModule(1, { size: 'M' });
  const strip = liveModule(2, { archetype: 'kpi_strip', size: 'XL' });
  const table = liveModule(3, { archetype: 'table', size: 'M' });

  it('lays a module reading again out with the answer it last drew', () => {
    const last = new Map([[strip.id, strip]]);
    const laid = layoutModulesOf([headline, pending(strip), table], last);
    expect(laid[0]).toBe(headline);
    expect(laid[1]?.envelope).toBe(strip.envelope);
    expect(laid[2]).toBe(table);
    // Without the hold the pending read leaves the flow its answer drew in: its row changes height.
    const ready = streamOf([headline, strip, table]);
    expect(streamOf([headline, pending(strip), table])).not.toEqual(ready);
    expect(streamOf(laid)).toEqual(ready);
  });

  it('holds nothing for a module never drawn, or one whose type changed', () => {
    const first = pending(strip);
    expect(layoutModulesOf([first], new Map())[0]).toBe(first);
    const morphed = { ...first, type: 'another-type' };
    expect(layoutModulesOf([morphed], new Map([[strip.id, strip]]))[0]).toBe(morphed);
  });
});

describe('the seeded Now skeleton', () => {
  it('holds one pending module per default type the catalog sizes, at that size', () => {
    const { modules, order } = seededNowSkeleton();
    const sized = LIVE_DEFAULT_NOW_TYPES.filter((type) => liveCatalogSize(type));
    expect(modules.map((module) => module.type)).toEqual(sized);
    for (const module of modules) {
      expect(module.size).toBe(liveCatalogSize(module.type) as LiveModule['size']);
      expect(module.envelope.status).toBe('pending');
    }
    expect(order).toEqual(modules.map((module) => module.id));
    expect(new Set(order).size).toBe(order.length);
    expect(order[0]).toBe(moduleId(1));
  });

  it("draws the seeds' cells through the canvas grid", () => {
    render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard: en }}>
        <NowSkeleton seeded />
      </NextIntlClientProvider>,
    );
    const skeleton = screen.getByTestId('live-now-skeleton');
    expect(skeleton.getAttribute('data-skeleton')).toBe('seeded');
    expect(screen.getAllByTestId('live-cell')).toHaveLength(seededNowSkeleton().modules.length);
  });

  it('keeps the generic shape for a saved board it cannot know', () => {
    render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ dashboard: en }}>
        <NowSkeleton />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('live-now-skeleton').getAttribute('data-skeleton')).toBeNull();
    expect(screen.queryAllByTestId('live-cell')).toHaveLength(0);
  });
});
