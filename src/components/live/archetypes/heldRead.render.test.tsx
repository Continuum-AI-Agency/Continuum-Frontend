// Good figures are never traded for a spinner or an error (Wave 1.2): a window switch keeps the old
// chart dimmed and named by its own window until the new read lands, and a read kept through a
// failed refresh says it could not update, with its own date.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { type LiveModule, livePending } from '@continuum/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { moduleOf, RECORDED } from './__fixtures__';
import { heldLabel, heldReadFor, notUpdated, notUpdatedLabel, windowWords } from './heldRead';
import type * as ArchetypesModule from './index';

let Archetypes: typeof ArchetypesModule;
beforeAll(async () => {
  Archetypes = await import('./index');
  await Archetypes.preloadArchetypes();
}, 30_000);
afterEach(cleanup);

function readyTrend(range = 'last_30d'): LiveModule {
  const entry = RECORDED.find(
    (candidate) => candidate.archetype === 'timeseries' && candidate.envelope.status === 'ready',
  );
  if (!entry) throw new Error('no recorded ready trend; re-record the fixtures');
  return moduleOf(entry, { params: { range } });
}

const pendingOf = (module: LiveModule, range: string): LiveModule => ({
  ...module,
  params: { range },
  envelope: livePending(module.envelope.source, ''),
});

function draw(module: LiveModule, locale = 'es') {
  const { ArchetypeBody } = Archetypes;
  return render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      <ArchetypeBody module={module} size="M" />
    </NextIntlClientProvider>,
  );
}

describe('held reads (pure)', () => {
  it('holds the last ready read of the same module only while it is pending', () => {
    const ready = readyTrend();
    expect(heldReadFor(pendingOf(ready, 'last_7d'), null)).toBeNull();
    expect(heldReadFor(pendingOf(ready, 'last_7d'), ready)?.params.range).toBe('last_30d');
    expect(heldReadFor(ready, ready)).toBeNull();
    expect(heldReadFor({ ...pendingOf(ready, 'last_7d'), type: 'another-type' }, ready)).toBeNull();
    expect(heldReadFor({ ...pendingOf(ready, 'last_7d'), id: 'another-id' }, ready)).toBeNull();
  });

  it('never holds a read that was not ready', () => {
    const ready = readyTrend();
    expect(heldReadFor(pendingOf(ready, 'last_7d'), pendingOf(ready, 'last_30d'))).toBeNull();
  });

  it('names a window in words', () => {
    expect(windowWords({ range: 'last_30d' }, undefined, 'es')).toBe('últimos 30 días');
    expect(windowWords({ range: 'last_7d' }, undefined, 'en')).toBe('last 7 days');
    expect(windowWords({}, { range: 'last_14d' }, 'es')).toBe('últimos 14 días');
    expect(windowWords({ since: '2026-11-01', until: '2026-11-30' }, undefined, 'es')).toBe(
      '1 nov – 30 nov',
    );
    expect(windowWords({}, undefined, 'es')).toBeNull();
    expect(heldLabel(readyTrend('last_30d'), 'es')).toBe(
      'Mostrando últimos 30 días · actualizando…',
    );
    expect(heldLabel({ ...readyTrend(), params: {} }, 'en')).toBe(
      'Showing the previous read · updating…',
    );
  });

  it('reads a ready envelope with a failure code as not updated, and nothing else', () => {
    const ready = readyTrend().envelope;
    expect(notUpdated(ready)).toBe(false);
    expect(notUpdated({ ...ready, reasonCode: 'read_failed' })).toBe(true);
    expect(notUpdated({ ...ready, reasonCode: 'platform_error' })).toBe(true);
    expect(notUpdated({ ...ready, reasonCode: 'no_data' })).toBe(false);
    expect(
      notUpdated({ status: 'unavailable', reasonCode: 'read_failed', source: ready.source }),
    ).toBe(false);
    expect(
      notUpdatedLabel({ ...ready, reasonCode: 'read_failed', asOf: '2026-12-12T14:05:00Z' }, 'es'),
    ).toMatch(/^No se pudo actualizar · datos del 12 dic/);
    expect(notUpdatedLabel({ ...ready, reasonCode: 'read_failed', asOf: undefined }, 'en')).toBe(
      "Couldn't update",
    );
  });
});

describe('held reads on the card', () => {
  it('keeps the old chart dimmed and named by its own window while the new window reads', () => {
    const ready = readyTrend('last_30d');
    const view = draw(ready);
    expect(screen.queryByTestId('live-held-read')).toBeNull();
    view.rerender(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <Archetypes.ArchetypeBody module={pendingOf(ready, 'last_7d')} size="M" />
      </NextIntlClientProvider>,
    );
    const held = screen.getByTestId('live-held-read');
    expect(screen.getByTestId('live-held-read-label').textContent).toBe(
      'Mostrando últimos 30 días · actualizando…',
    );
    // The old figures cannot be pointed at or asked about: they are not this module's any more.
    const inert = held.querySelector('[inert]');
    expect(inert).not.toBeNull();
    expect(inert?.querySelector('[data-envelope-status], svg, table, [data-form]')).not.toBeNull();
    expect(screen.queryByTestId('live-archetype-loading')).toBeNull();

    // The new read lands: the old one goes, nothing is dimmed.
    const landed = { ...ready, params: { range: 'last_7d' } };
    view.rerender(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <Archetypes.ArchetypeBody module={landed} size="M" />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByTestId('live-held-read')).toBeNull();
  });

  it('draws the reading state when there is no earlier read to hold', () => {
    draw(pendingOf(readyTrend(), 'last_7d'));
    expect(screen.queryByTestId('live-held-read')).toBeNull();
  });

  it("never lends one card's read to another card drawing the same module pending", () => {
    const ready = readyTrend();
    draw(ready);
    draw(pendingOf(ready, 'last_7d'));
    expect(screen.queryByTestId('live-held-read')).toBeNull();
  });

  it('says a kept read could not update, with its own date, and still draws it', () => {
    const ready = readyTrend();
    const kept: LiveModule = {
      ...ready,
      envelope: {
        ...ready.envelope,
        reasonCode: 'read_failed',
        reason: 'down',
        asOf: '2026-12-12T14:05:00Z',
      },
    };
    const view = draw(kept);
    expect(screen.getByTestId('live-not-updated').textContent).toMatch(
      /^No se pudo actualizar · datos del 12 dic/,
    );
    expect(view.container.querySelector('[data-envelope-status="ready"]')).not.toBeNull();
    cleanup();
    draw(ready);
    expect(screen.queryByTestId('live-not-updated')).toBeNull();
  });
});
