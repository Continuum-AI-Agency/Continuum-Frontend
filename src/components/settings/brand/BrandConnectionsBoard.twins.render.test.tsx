// Ajustes · Conexiones, an account connected twice (mockup 04, approved 2026-12-29): the platform
// row says «Conectada dos veces» and that the up-to-date link is read; under it each link with its
// owner and date, «Se lee de aquí» on the one read and «No se usa» on the other, which offers
// «Quitar esta conexión» first and «Volver a conectar». Generic names only.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BrandConnectionsBoard } from './BrandConnectionsBoard';
import type { BoardAccount, BoardRow } from './connectionBoard';

afterEach(cleanup);

const twinAccount = (over: Partial<BoardAccount>): BoardAccount => ({
  id: 'a',
  name: '@shop',
  externalId: 'ig-1',
  viaUserId: null,
  isAds: false,
  broken: false,
  twin: null,
  ...over,
});

const instagram: BoardRow = {
  id: 'instagram',
  status: 'connected',
  accounts: [
    twinAccount({
      id: 'ig-old',
      viaUserId: 'mate-2',
      twin: {
        readFrom: false,
        readGrant: 'lacking',
        needsReconnect: false,
        renewedAt: '2025-12-09T10:00:00.000Z',
      },
    }),
    twinAccount({
      id: 'ig-new',
      viaUserId: 'mate-1',
      twin: {
        readFrom: true,
        readGrant: 'granted',
        needsReconnect: false,
        renewedAt: '2026-12-21T10:00:00.000Z',
      },
    }),
  ],
  lastSyncAt: null,
  linkedAt: null,
  problem: null,
  brokenCount: 0,
  fix: null,
};

const NAMES: Record<string, string> = { 'mate-1': 'Ana', 'mate-2': 'Luis' };

function draw(
  onRemove = mock((_id: string) => {}),
  onAssign = mock((_row?: string) => {}),
  locale = 'es',
) {
  render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      <BrandConnectionsBoard
        rows={[instagram]}
        onAssign={onAssign}
        onRemove={onRemove}
        teammateName={(id) => NAMES[id] ?? id}
      />
    </NextIntlClientProvider>,
  );
  return { onRemove, onAssign };
}

describe('Ajustes · Conexiones: an account connected twice', () => {
  it('says it is connected twice and that the up-to-date link is read', () => {
    draw();
    const group = screen.getByTestId('connection-twins');
    expect(within(group).getByText('Conectada dos veces')).toBeTruthy();
    expect(
      within(group).getByText(
        'Esta cuenta está conectada dos veces. Leemos siempre la conexión al día.',
      ),
    ).toBeTruthy();
  });

  it('lists the link read first, with its owner, date, grant and «Se lee de aquí»', () => {
    draw();
    const links = screen.getAllByTestId('connection-twin');
    expect(links.map((link) => link.getAttribute('data-read'))).toEqual(['true', 'false']);
    const read = links[0] as HTMLElement;
    expect(read.textContent).toContain('Conexión de Ana · renovada el 21 dic 2026');
    expect(read.textContent).toContain(
      'Tiene el permiso para leer alcance e interacciones. De aquí se lee.',
    );
    expect(within(read).getByText('Se lee de aquí')).toBeTruthy();
    expect(within(read).queryByRole('button')).toBeNull();
  });

  it('marks the other «No se usa», with «Quitar esta conexión» first and «Volver a conectar»', () => {
    const { onRemove, onAssign } = draw();
    const unused = screen.getAllByTestId('connection-twin')[1] as HTMLElement;
    expect(unused.textContent).toContain('Conexión de Luis · última vez el 9 dic 2025');
    expect(unused.textContent).toContain(
      'Le falta el permiso para leer alcance e interacciones. Ya no se usa para leer.',
    );
    expect(within(unused).getByText('No se usa')).toBeTruthy();
    const buttons = within(unused).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Quitar esta conexión',
      'Volver a conectar',
    ]);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(onRemove).toHaveBeenCalledWith('ig-old');
    fireEvent.click(buttons[1] as HTMLElement);
    expect(onAssign).toHaveBeenCalledWith('instagram');
  });

  it('names the caller’s own link «Tu conexión», and reads in English too', () => {
    render(
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <BrandConnectionsBoard
          rows={[
            { ...instagram, accounts: instagram.accounts.map((a) => ({ ...a, viaUserId: null })) },
          ]}
          onAssign={() => {}}
          onRemove={() => {}}
          teammateName={(id) => id}
        />
      </NextIntlClientProvider>,
    );
    const links = screen.getAllByTestId('connection-twin');
    expect(links[0]?.textContent).toContain('Your connection');
    expect(
      within(links[1] as HTMLElement).getByRole('button', { name: 'Remove this connection' }),
    ).toBeTruthy();
    expect(within(links[1] as HTMLElement).getByText('Not used')).toBeTruthy();
  });

  it('offers no removal while the board cannot assign', () => {
    render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <BrandConnectionsBoard
          rows={[instagram]}
          onAssign={() => {}}
          onRemove={() => {}}
          assignDisabled
          teammateName={(id) => NAMES[id] ?? id}
        />
      </NextIntlClientProvider>,
    );
    const unused = screen.getAllByTestId('connection-twin')[1] as HTMLElement;
    for (const button of within(unused).getAllByRole('button'))
      expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
