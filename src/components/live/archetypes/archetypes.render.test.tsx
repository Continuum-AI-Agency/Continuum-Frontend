// Every archetype, every size, every envelope state, in en and es, drawn from envelopes the
// Backend's own Live mappers answered for a beta brand (__fixtures__/recorded.json). A renderer passes
// when it draws without a React error, never falls to the invalid state on a real payload, and
// draws only figures its payload carries (no fabricated number reaches the screen).
//
// The five V2 archetypes (sankey, scenario, retention, bubble_map, board) have no producer yet, so
// no real read exists to record: they run the same matrix on the SYNTHETIC shape fixtures in
// __fixtures__/v2.ts (generic names, no brand), as do the event_marks overlay variants of
// timeseries and comparison. A V1 archetype still needs a real recorded read.
//
// The executable form is lane J's component; it is replaced here by a stub that proves the
// executable_form renderer delegates to it with the module. `mock.module` is process-wide, so
// this file mocks nothing else.

import { afterAll, afterEach, beforeAll, describe, expect, it, mock, spyOn } from 'bun:test';
import {
  ArchetypeDataSchemas,
  LIVE_ARCHETYPES_LIST,
  type LiveArchetype,
  type LiveModule,
  liveEnvelopeSchema,
  liveMissing,
  liveModuleSchema,
  liveUnavailable,
} from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType, ReactNode } from 'react';
import {
  anyRecordedOf,
  moduleOf,
  pendingModuleOf,
  RECORDED,
  type RecordedEntry,
  recordedOf,
} from './__fixtures__';
import { measureChartContainers } from './__fixtures__/measuredChart';
import { SYNTHETIC, SYNTHETIC_BRAND_ID, syntheticOf } from './__fixtures__/v2';
import type { ArchetypeBodyProps } from './ArchetypeBody';
import type { ArchetypeSize } from './types';

function ExecutableFormStub({ module }: { module: LiveModule }) {
  return <div data-module-id={module.id} data-testid="executable-form-stub" />;
}
mock.module('../executable', () => ({ ExecutableForm: ExecutableFormStub }));

let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
/** False when another test file in the same process replaced the executable seam or this
 *  renderer (the Live page bench stubs both): the delegation is then not observable here, and
 *  this file only checks that the archetype draws without an error or an invalid state. */
let stubActive = false;
/** Charts get a real container size here, so the matrix lays out every chart it draws. */
let restoreMeasure: (() => void) | null = null;
beforeAll(async () => {
  restoreMeasure = measureChartContainers();
  ({ ArchetypeBody } = await import('./ArchetypeBody'));
  // Probe: is this file's stub the one an executable_form module draws through?
  const probe = recordedOf('executable_form', 'ready')[0];
  if (probe) {
    const view = render(
      <Provider locale="en">
        <ArchetypeBody view="data" module={moduleOf(probe)} size="M" />
      </Provider>,
    );
    stubActive = view.container.querySelector('[data-testid="executable-form-stub"]') !== null;
    view.unmount();
  }
  // The cold import pulls the archetype renderers and every visual form: past bun's 5 s hook
  // default when other files load in parallel, though seconds alone.
}, 30_000);

afterEach(cleanup);
afterAll(() => restoreMeasure?.());

const SIZES: readonly ArchetypeSize[] = ['S', 'M', 'L', 'XL'];
const LOCALES = ['en', 'es'] as const;

function Provider({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

/** recharts' complaint when it is handed a 0×0 surface — the chart drew nothing. */
const ZERO_SIZE_CHART = 'of chart should be greater than 0';

function draw(module: LiveModule, size: ArchetypeSize, locale: string) {
  const errors: unknown[][] = [];
  const spy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args);
  });
  const warnSpy = spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes(ZERO_SIZE_CHART)) errors.push(args);
  });
  try {
    const view = render(
      <Provider locale={locale}>
        <ArchetypeBody view="data" module={module} size={size} />
      </Provider>,
    );
    return { ...view, errors };
  } finally {
    spy.mockRestore();
    warnSpy.mockRestore();
  }
}

type FigureLike = { label: string; value: number | null; unit: string };

/** Every LiveFigure anywhere in a payload. */
function payloadFigures(node: unknown, out: FigureLike[] = []): FigureLike[] {
  if (Array.isArray(node)) for (const item of node) payloadFigures(item, out);
  else if (node && typeof node === 'object') {
    const record = node as Record<string, unknown>;
    if (typeof record.label === 'string' && typeof record.unit === 'string' && 'value' in record) {
      out.push(record as unknown as FigureLike);
    }
    for (const value of Object.values(record)) payloadFigures(value, out);
  }
  return out;
}

function stateModule(archetype: LiveArchetype, status: 'missing' | 'unavailable'): LiveModule {
  const recorded = recordedOf(archetype, status)[0];
  if (recorded) return moduleOf(recorded);
  const carrier: RecordedEntry =
    anyRecordedOf(archetype) ??
    ({
      type: `state-${archetype}`,
      archetype,
      size: 'M',
      title: { es: archetype, en: archetype },
      brandId: RECORDED[0]?.brandId ?? '00000000-0000-4000-8000-200000000002',
      recordedAt: '2026-12-02T00:00:00.000Z',
      envelope: liveUnavailable({ surface: 'http' }, 'not_deployed', ''),
    } satisfies RecordedEntry);
  const envelope =
    status === 'missing'
      ? liveMissing(carrier.envelope.source, 'no_ad_account', '', {
          label: 'Connect',
          action: '/settings/integrations',
        })
      : liveUnavailable(carrier.envelope.source, 'not_deployed', '');
  return moduleOf({ ...carrier, envelope });
}

describe('the recording', () => {
  it('holds only envelopes and modules that pass the contract', () => {
    expect(RECORDED.length).toBeGreaterThan(0);
    for (const entry of RECORDED) {
      expect(liveEnvelopeSchema.safeParse(entry.envelope).success).toBe(true);
      expect(liveModuleSchema.safeParse(moduleOf(entry)).success).toBe(true);
      if (entry.envelope.status === 'ready') {
        const parsed = ArchetypeDataSchemas[entry.archetype].safeParse(entry.envelope.data);
        expect(parsed.success ? null : `${entry.type}: ${parsed.error.message}`).toBeNull();
      }
    }
  });

  it('covers every archetype with a ready envelope (a real read, or a V2 shape fixture)', () => {
    const uncovered = LIVE_ARCHETYPES_LIST.filter(
      (archetype) =>
        recordedOf(archetype, 'ready').length === 0 && syntheticOf(archetype).length === 0,
    );
    expect(uncovered).toEqual([]);
  });

  it('keeps synthetic fixtures out of the recording and off any real brand', () => {
    expect(RECORDED.some((entry) => entry.synthetic)).toBe(false);
    for (const entry of SYNTHETIC) {
      expect(entry.synthetic).toBe(true);
      expect(entry.brandId).toBe(SYNTHETIC_BRAND_ID);
      expect(liveModuleSchema.safeParse(moduleOf(entry)).success).toBe(true);
    }
  });
});

for (const archetype of LIVE_ARCHETYPES_LIST) {
  describe(archetype, () => {
    const ready = [...recordedOf(archetype, 'ready'), ...syntheticOf(archetype)];

    for (const entry of ready) {
      for (const locale of LOCALES) {
        it(`draws ${entry.type} @${entry.brandId.slice(0, 8)} at every size in ${locale}`, () => {
          const module = moduleOf(entry);
          const allowed = payloadFigures(entry.envelope.data);
          for (const size of SIZES) {
            const { container, errors, unmount } = draw(module, size, locale);
            expect(errors.map((args) => String(args[0]).slice(0, 200))).toEqual([]);
            expect(container.querySelector('[data-envelope-state="invalid"]')).toBeNull();
            if (archetype === 'executable_form') {
              if (stubActive) {
                const stub = container.querySelector('[data-testid="executable-form-stub"]');
                expect(stub?.getAttribute('data-module-id')).toBe(module.id);
              }
            } else {
              const root = container.querySelector(`[data-archetype="${archetype}"]`);
              expect(root?.getAttribute('data-size')).toBe(size);
            }
            const drawn = [...container.querySelectorAll('[data-live-figure]')];
            for (const node of drawn) {
              const label = node.getAttribute('data-live-figure');
              const raw = node.getAttribute('data-figure-raw');
              const match = allowed.some(
                (figure) =>
                  (figure.value == null ? '' : String(figure.value)) === raw &&
                  (figure.label === label || archetype === 'timeseries'),
              );
              expect(match ? null : `${label}=${raw}`).toBeNull();
            }
            if (
              allowed.length > 0 &&
              archetype !== 'executable_form' &&
              archetype !== 'questionnaire'
            ) {
              expect(drawn.length).toBeGreaterThan(0);
            }
            unmount();
          }
        });
      }
    }

    it('shows a pending skeleton, busy and without figures', () => {
      for (const size of SIZES) {
        const { container, errors, unmount } = draw(pendingModuleOf(archetype), size, 'en');
        expect(errors).toEqual([]);
        const state = container.querySelector('[data-envelope-state="pending"]');
        expect(state?.getAttribute('aria-busy')).toBe('true');
        expect(container.querySelectorAll('[data-live-figure]').length).toBe(0);
        // A square tile grows with the card's width and ran a wide card into a scroll.
        expect(state?.querySelector('.aspect-square')).toBeNull();
        unmount();
      }
    });

    it('says what is missing and offers the fix', () => {
      const module = stateModule(archetype, 'missing');
      for (const locale of LOCALES) {
        const { container, errors, unmount } = draw(module, 'M', locale);
        expect(errors).toEqual([]);
        expect(container.querySelector('[data-envelope-state="missing"]')).not.toBeNull();
        const reason = container.querySelector('[data-envelope-reason]')?.textContent ?? '';
        expect(reason.length).toBeGreaterThan(0);
        if (module.envelope.fix) {
          const fix = container.querySelector('[data-action-kind]');
          expect(fix?.textContent).toContain(module.envelope.fix.label);
        }
        expect(container.querySelectorAll('[data-live-figure]').length).toBe(0);
        unmount();
      }
    });

    it('says why it is unavailable', () => {
      const module = stateModule(archetype, 'unavailable');
      for (const locale of LOCALES) {
        const { container, errors, unmount } = draw(module, 'S', locale);
        expect(errors).toEqual([]);
        expect(container.querySelector('[data-envelope-state="unavailable"]')).not.toBeNull();
        expect(
          (container.querySelector('[data-envelope-reason]')?.textContent ?? '').length,
        ).toBeGreaterThan(0);
        unmount();
      }
    });

    it('never shows a machine code as the reason; the code stays in the tooltip', () => {
      const carrier = stateModule(archetype, 'unavailable');
      const raw = 'edge_function_error:paid-media-reporting/metrics:502';
      const module: LiveModule = {
        ...carrier,
        envelope: liveUnavailable(carrier.envelope.source, 'platform_error', raw),
      };
      const { container, unmount } = draw(module, 'S', 'es');
      const reason = container.querySelector('[data-envelope-reason]');
      expect(reason?.textContent).not.toContain('edge_function_error');
      expect(reason?.textContent?.length).toBeGreaterThan(0);
      expect(reason?.getAttribute('title')).toBe(raw);
      unmount();
    });

    it('refuses a ready payload that does not match its schema', () => {
      const carrier = pendingModuleOf(archetype);
      const broken: LiveModule = {
        ...carrier,
        envelope: { status: 'ready', data: { unexpected: true }, source: carrier.envelope.source },
      };
      const { container, unmount } = draw(broken, 'L', 'en');
      expect(container.querySelector('[data-envelope-state="invalid"]')).not.toBeNull();
      expect(container.querySelectorAll('[data-live-figure]').length).toBe(0);
      unmount();
    });
  });
}
