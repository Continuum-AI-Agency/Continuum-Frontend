// A rail group and its panel (owner-approved menu A, 2026-12-31): the group is a button with
// aria-haspopup="menu" and aria-expanded; the panel is role="menu", named after the group; ↓, →,
// Enter open it; ↑ ↓ move; ← and Esc close it and give focus back to the group. A grey row is
// disabled, the page the person is on says so, and a group with news is named by it. Invented
// data; stand-in: navigation.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import navigation from '../../../../messages/navigation/es.json';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
  useParams: () => ({ locale: 'es' }),
}));

let NavGroupMenu: typeof import('./NavGroupMenu').NavGroupMenu;
let buildMenuModel: typeof import('./menuModel').buildMenuModel;
beforeAll(async () => {
  ({ NavGroupMenu } = await import('./NavGroupMenu'));
  ({ buildMenuModel } = await import('./menuModel'));
}, COLD_IMPORT_TIMEOUT_MS);

const messages = navigation as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  if (key === 'navTrailReady') return `${values?.count} listos`;
  if (key === 'navToolCount') return `${values?.count} herramientas`;
  if (key === 'navGroupNews') return `${values?.group}: ${values?.tool} · ${values?.trail}`;
  return messages[key] ?? key;
};

function groupOf(
  id: string,
  over: { rendersReady?: number; automations?: boolean; path?: string },
) {
  const model = buildMenuModel({
    t,
    access: { locked: [], automations: over.automations ?? true, hasLive: true },
    pathname: over.path ?? '/dashboard',
    params: new URLSearchParams(),
    rendersReady: over.rendersReady ?? 0,
    isAdmin: false,
  });
  const group = model.groups.find((one) => one.id === id);
  if (!group) throw new Error(`no group ${id}`);
  return group;
}

const picked: string[] = [];
function renderGroup(id: string, over: Parameters<typeof groupOf>[1] = {}) {
  return render(
    <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ navigation }}>
      <NavGroupMenu
        group={groupOf(id, over)}
        handlers={{ onAction: (row) => picked.push(`action:${row.id}`) }}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  picked.length = 0;
});

const trigger = (id: string) => screen.getByTestId(`nav-group-${id}`);
const panel = (id: string) => screen.queryByTestId(`nav-panel-${id}`);
const key = async (k: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: k });
  });
};
async function until(holds: () => boolean, timeout = 3_000) {
  const start = Date.now();
  while (!holds()) {
    if (Date.now() - start > timeout) throw new Error(`still waiting after ${timeout}ms`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}

describe('a rail group', () => {
  it('is a button that says it opens a menu, closed at first', () => {
    renderGroup('create');
    const button = trigger('create');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Crear');
    expect(button.textContent).toBe('Crear');
    expect(panel('create')).toBeNull();
  });

  it('→ opens its panel: a menu named after the group, with its sections and rows', async () => {
    renderGroup('create');
    act(() => trigger('create').focus());
    await key('ArrowRight');
    await until(() => panel('create') !== null);
    expect(trigger('create').getAttribute('aria-expanded')).toBe('true');
    const menu = panel('create') as HTMLElement;
    expect(menu.getAttribute('role')).toBe('menu');
    expect(menu.getAttribute('aria-label')).toBe('Crear');
    expect(menu.textContent).toContain('5 herramientas');
    const rows = within(menu).getAllByRole('menuitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Calendario',
      'Biblioteca',
      'Lienzo',
      'Forge',
      'Modelos 3Den Chat',
    ]);
    expect(rows[1]?.getAttribute('href')).toBe('/library');
  });

  it('↓ moves through the rows; ← closes the panel and gives focus back to the group', async () => {
    renderGroup('create');
    act(() => trigger('create').focus());
    await key('ArrowDown');
    await until(() => panel('create') !== null);
    await until(() => document.activeElement?.textContent === 'Calendario');
    await key('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Biblioteca');
    await key('ArrowLeft');
    await until(() => panel('create') === null);
    await until(() => document.activeElement === trigger('create'));
  });

  it('Esc closes it too', async () => {
    renderGroup('measure');
    act(() => trigger('measure').focus());
    await key('ArrowDown');
    await until(() => panel('measure') !== null);
    await key('Escape');
    await until(() => panel('measure') === null);
    expect(trigger('measure').getAttribute('aria-expanded')).toBe('false');
  });

  it('Escucha, which has no page, runs its action', async () => {
    renderGroup('measure');
    act(() => trigger('measure').focus());
    await key('ArrowDown');
    await until(() => panel('measure') !== null);
    const escucha = screen.getByTestId('nav-row-listening');
    expect(escucha.tagName).not.toBe('A');
    await act(async () => {
      fireEvent.click(escucha);
    });
    expect(picked).toEqual(['action:listening']);
  });

  it('a grey Automatizaciones is disabled and says «Próximamente»', async () => {
    renderGroup('automate', { automations: false });
    act(() => trigger('automate').focus());
    await key('ArrowDown');
    await until(() => panel('automate') !== null);
    const row = screen.getByTestId('nav-row-automations');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.textContent).toContain(messages.comingSoon);
  });

  it('the page the person is on is marked in its panel, and its group too', async () => {
    renderGroup('automate', { path: '/watches' });
    expect(trigger('automate').getAttribute('data-current')).toBe('true');
    act(() => trigger('automate').focus());
    await key('ArrowDown');
    await until(() => panel('automate') !== null);
    expect(screen.getByTestId('nav-row-adWatches').getAttribute('aria-current')).toBe('page');
  });

  it('a group with ready renders wears the dot and is named by the news', () => {
    renderGroup('create', { rendersReady: 3 });
    expect(trigger('create').getAttribute('aria-label')).toBe('Crear: Forge · 3 listos');
    expect(trigger('create').querySelector('[aria-hidden="true"].rounded-full')).not.toBeNull();
  });
});
