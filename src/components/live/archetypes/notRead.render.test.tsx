// A module whose read did not land shows no figures, ever (owner 2026-12-29), and says it the way
// the calls' board already does (approved 12-28): «No se pudo leer», the red box with why, then the
// way back. A broken connection offers «Volver a conectar <plataforma>» first and «Volver a leer»;
// a read that failed twice (the Backend asks once more in silence) offers «Volver a leer». A module
// that was never connected still says «Conectar …» in the calm empty state: nothing broke.
// Generic data only.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import {
  type LiveEnvelope,
  type LiveModule,
  liveMissing,
  liveUnavailable,
} from '@continuum/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentType } from 'react';
import { anyRecordedOf, moduleOf } from './__fixtures__';
import type { ArchetypeBodyProps } from './ArchetypeBody';

let ArchetypeBody: ComponentType<ArchetypeBodyProps>;
beforeAll(async () => {
  ({ ArchetypeBody } = await import('./ArchetypeBody'));
  await (await import('./registry')).preloadArchetypes();
}, 30_000);

afterEach(cleanup);

function moduleWith(envelope: LiveEnvelope, overrides: Partial<LiveModule> = {}): LiveModule {
  const carrier = anyRecordedOf('kpi_strip');
  if (!carrier) throw new Error('no kpi_strip fixture');
  return moduleOf(
    { ...carrier, envelope: { ...envelope, source: carrier.envelope.source } },
    overrides,
  );
}

function draw(module: LiveModule, locale: 'es' | 'en' = 'es') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      <ArchetypeBody view="data" module={module} size="M" />
    </NextIntlClientProvider>,
  );
}

const SOURCE = { surface: 'http' as const };

describe('a module whose connection broke', () => {
  it('shows the red box with why, «Volver a conectar Instagram» and «Volver a leer», no figures', () => {
    const module = moduleWith(
      liveMissing(
        SOURCE,
        'needs_integration',
        'La sesión de Instagram conectada a esta marca venció o fue revocada. Reconecta Instagram y este módulo responderá: ¿Qué publicaciones funcionaron mejor?',
        {
          label: 'Reconectar Instagram',
          action: '/settings?section=integrations&platform=instagram',
        },
      ),
    );
    const { container } = draw(module);
    const state = container.querySelector('[data-envelope-state="missing"]');
    expect(state?.getAttribute('data-not-read')).toBe('reconnect');
    const box = screen.getByTestId('call-failure');
    expect(box.textContent).toContain('La sesión de Instagram conectada a esta marca venció');
    const reconnect = screen.getByRole('link', { name: 'Volver a conectar Instagram' });
    expect(reconnect.getAttribute('href')).toContain(
      '/settings?section=integrations&platform=instagram',
    );
    expect(screen.getByRole('button', { name: 'Volver a leer' })).toBeTruthy();
    expect(container.querySelectorAll('[data-live-figure]').length).toBe(0);
  });

  it('a lost permission reads the same, naming its platform; in English too', () => {
    const module = moduleWith(
      liveMissing(
        SOURCE,
        'permission_denied',
        'Meta does not let the Meta login connected to this brand read this ad account.',
        {
          label: 'Reconnect Meta',
          action: '/settings/integrations',
        },
      ),
    );
    draw(module, 'en');
    expect(screen.getByRole('link', { name: 'Reconnect Meta' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Read again' })).toBeTruthy();
  });
});

describe('a broken connection with no words of its own', () => {
  it('says which connection lapsed in the reader’s language', () => {
    const module = moduleWith(
      liveMissing(SOURCE, 'needs_integration', '', {
        label: 'Reconectar Meta',
        action: '/settings/integrations',
      }),
    );
    draw(module);
    expect(screen.getByTestId('call-failure').textContent).toContain(
      'Se venció la conexión con Meta. Vuelve a conectarla para leer sus cifras.',
    );
    cleanup();
    draw(module, 'en');
    expect(screen.getByTestId('call-failure').textContent).toContain(
      'The Meta connection expired. Reconnect it to read its figures.',
    );
  });
});

describe('a broken connection whose fix names no platform', () => {
  it('says «Volver a conectar» alone, never the words after it', () => {
    for (const label of ['Reconnect the ad platform', 'Reconectar it in Settings']) {
      const module = moduleWith(
        liveMissing(SOURCE, 'needs_integration', '', { label, action: '/settings/integrations' }),
      );
      const { container } = draw(module);
      expect(container.querySelector('[data-not-read="reconnect"]')).not.toBeNull();
      expect(screen.getByRole('link', { name: 'Volver a conectar' })).toBeTruthy();
      expect(screen.getByTestId('call-failure').textContent).toContain(
        'Se venció una conexión de esta marca. Vuelve a conectarla para leer sus cifras.',
      );
      cleanup();
    }
  });
});

describe('a module whose read failed', () => {
  it('shows the red box with why and «Volver a leer», no figures and no reconnect', () => {
    const module = moduleWith(
      liveUnavailable(
        SOURCE,
        'platform_error',
        'La plataforma no respondió. Prueba de nuevo en un momento.',
      ),
    );
    const { container } = draw(module);
    const state = container.querySelector('[data-envelope-state="unavailable"]');
    expect(state?.getAttribute('data-not-read')).toBe('failed');
    expect(within(state as HTMLElement).getByTestId('call-failure').textContent).toContain(
      'La plataforma no respondió',
    );
    expect(screen.getByRole('button', { name: 'Volver a leer' })).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelectorAll('[data-live-figure]').length).toBe(0);
  });

  it('a locked module offers no «Volver a leer»', () => {
    const module = moduleWith(liveUnavailable(SOURCE, 'read_failed', ''), { locked: true });
    draw(module);
    expect(screen.getByTestId('call-failure')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Volver a leer' })).toBeNull();
  });
});

describe('a module never connected', () => {
  it('keeps the calm empty state and its «Conectar …» fix: nothing broke', () => {
    const module = moduleWith(
      liveMissing(SOURCE, 'no_organic_account', 'No hay una cuenta de Instagram conectada.', {
        label: 'Conectar Instagram',
        action: '/settings?section=integrations&platform=instagram',
      }),
    );
    const { container } = draw(module);
    expect(container.querySelector('[data-not-read]')).toBeNull();
    expect(screen.queryByTestId('call-failure')).toBeNull();
    expect(container.querySelector('[data-action-kind]')?.textContent).toContain(
      'Conectar Instagram',
    );
  });
});
