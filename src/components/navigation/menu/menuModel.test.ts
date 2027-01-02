// The left menu as one person sees it: Live (every brand's home) and Chat, the three verb
// groups with what the plan includes, Automatizaciones grey where it cannot be used, the current
// page, Forge's «N listos» with the group's dot, and Ajustes.

import { describe, expect, it } from 'bun:test';
import es from '../../../../messages/navigation/es.json';
import { LiveIcon } from '../navIcons';
import { buildMenuModel } from './menuModel';

const messages = es as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  if (key === 'navTrailReady') return `${values?.count} listos`;
  if (key === 'navToolCount') return `${values?.count} herramientas`;
  if (key === 'navGroupNews') return `${values?.group}: ${values?.tool} · ${values?.trail}`;
  return messages[key] ?? `MISSING:${key}`;
};
const OPEN = { locked: [], automations: true, hasLive: true } as const;
const params = (query = '') => new URLSearchParams(query);
const build = (over: Partial<Parameters<typeof buildMenuModel>[0]> = {}) =>
  buildMenuModel({
    t,
    access: OPEN,
    pathname: '/dashboard',
    params: params(),
    rendersReady: 0,
    isAdmin: false,
    ...over,
  });
const rowsOf = (model: ReturnType<typeof build>, id: string) =>
  model.groups.find((group) => group.id === id)?.sections.flatMap((section) => section.rows) ?? [];

describe('buildMenuModel', () => {
  it('leads with Live (current on /dashboard) and Chat, in the person’s words', () => {
    const model = build();
    expect(model.home).toMatchObject({ label: 'Live', href: '/dashboard', current: true });
    expect(model.home.icon).toBe(LiveIcon);
    expect(model.chat).toMatchObject({ label: 'Chat', href: '/chat', current: false });
    expect(build({ pathname: '/chat' }).chat.current).toBe(true);
  });

  it('says Live for a brand without Live too: /dashboard is Live for every brand (2027-01-01)', () => {
    const home = build({ access: { ...OPEN, hasLive: false } }).home;
    expect(home).toMatchObject({ label: messages.navLive, href: '/dashboard', current: true });
    expect(home.icon).toBe(LiveIcon);
  });

  it('draws Crear, Medir and Automatizar with their sections, rows and counts', () => {
    const model = build();
    expect(model.groups.map((group) => [group.id, group.label, group.note])).toEqual([
      ['create', 'Crear', '5 herramientas'],
      ['measure', 'Medir', '5 herramientas'],
      ['automate', 'Automatizar', '4 herramientas'],
    ]);
    const create = model.groups[0];
    expect(create?.sections.map((section) => section.label)).toEqual(['Contenido', 'Producción']);
    expect(rowsOf(model, 'create').map((row) => [row.label, row.href])).toEqual([
      ['Calendario', '/organic?tab=planner'],
      ['Biblioteca', '/library'],
      ['Lienzo', '/ai-studio'],
      ['Forge', '/forge'],
      ['Modelos 3D', '/chat?new=1&prompt=cad'],
    ]);
    expect(model.groups[2]?.sections.map((section) => section.label)).toEqual([null]);
  });

  it('Escucha is an action (no page) and says it opens in Live; Modelos 3D says «en Chat»', () => {
    const escucha = rowsOf(build(), 'measure').find((row) => row.id === 'listening');
    expect(escucha).toMatchObject({ href: null, trail: 'en Live' });
    const models = rowsOf(build(), 'create').find((row) => row.id === 'models3d');
    expect(models?.trail).toBe('en Chat');
  });

  it('hides what the plan lacks, with no lock; Modelos 3D goes with the chat', () => {
    const model = build({ access: { ...OPEN, locked: ['paid_media', 'organic_agent', 'studio'] } });
    const ids = model.groups.flatMap((group) =>
      group.sections.flatMap((section) => section.rows.map((row) => row.id)),
    );
    for (const gone of [
      'calendar',
      'canvas',
      'forge',
      'models3d',
      'organicAnalytics',
      'reports',
      'optimizer',
    ])
      expect(ids).not.toContain(gone);
    expect(ids).toContain('library');
    expect(model.groups.find((group) => group.id === 'create')?.note).toBe('1 herramientas');
    // Either plan opens the chat, so Modelos 3D comes back with one of them.
    const paidOnly = build({ access: { ...OPEN, locked: ['organic_agent'] } });
    expect(rowsOf(paidOnly, 'create').map((row) => row.id)).toContain('models3d');
  });

  it('greys Automatizaciones with «Próximamente» where it cannot be used', () => {
    const row = rowsOf(build({ access: { ...OPEN, automations: false } }), 'automate').find(
      (one) => one.id === 'automations',
    );
    expect(row).toMatchObject({ soon: true, trail: messages.comingSoon, hot: false });
    const open = rowsOf(build(), 'automate').find((one) => one.id === 'automations');
    expect(open).toMatchObject({ soon: false, trail: null });
  });

  it('marks the page the person is on and its group', () => {
    const model = build({ pathname: '/organic', params: params('tab=metrics') });
    expect(model.groups.find((group) => group.current)?.id).toBe('measure');
    const rows = rowsOf(model, 'measure');
    expect(rows.find((row) => row.current)?.id).toBe('organicAnalytics');
    expect(model.home.current).toBe(false);
  });

  it('puts Forge’s ready renders on its row and the group’s news', () => {
    const model = build({ rendersReady: 3 });
    const forge = rowsOf(model, 'create').find((row) => row.id === 'forge');
    expect(forge).toMatchObject({ trail: '3 listos', hot: true });
    expect(model.groups[0]?.news).toBe('Crear: Forge · 3 listos');
    expect(build().groups[0]?.news).toBeNull();
  });

  it('Ajustes lists its rows, Administración only for app admins, and knows where the person is', () => {
    expect(build().settings.sections[0]?.rows.map((row) => row.id)).toEqual([
      'brand',
      'connections',
      'team',
      'billing',
      'all',
    ]);
    expect(build({ isAdmin: true }).settings.sections[0]?.rows.at(-1)?.id).toBe('admin');
    const onTeam = build({ pathname: '/settings/members' });
    expect(onTeam.settings.current).toBe(true);
    expect(onTeam.settings.sections[0]?.rows.find((row) => row.current)?.id).toBe('team');
  });
});
