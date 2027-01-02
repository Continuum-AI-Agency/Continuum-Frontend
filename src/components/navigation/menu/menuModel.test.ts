// The left menu as one person sees it (navigation v2, owner 2027-01-01 night): Live (or Inicio
// without Live) and Chat, then Live's sections — Canales Pagos, Orgánico, Creativos, Ejecutar —
// each with its tools and then «Live», the section's board; Automatizaciones grey where it cannot
// be used, the current page or board, Forge's «N listos» with Creativos's dot, Ejecutar's count,
// and Ajustes.

import { describe, expect, it } from 'bun:test';
import es from '../../../../messages/navigation/es.json';
import { LiveIcon } from '../navIcons';
import { buildMenuModel, type MenuLive } from './menuModel';

const messages = es as Record<string, string>;
const t = (key: string, values?: Record<string, string | number>) => {
  if (key === 'navTrailReady') return `${values?.count} listos`;
  if (key === 'navToolCount') return `${values?.count} herramientas`;
  if (key === 'navGroupNews') return `${values?.group}: ${values?.tool} · ${values?.trail}`;
  if (key === 'navTabLiveAria') return `Live · ${values?.section}`;
  if (key === 'navExecuteCount') return `${values?.section}: ${values?.count} pendientes`;
  return messages[key] ?? `MISSING:${key}`;
};
const OPEN = { locked: [], automations: true, hasLive: true } as const;
const PAID = '0b6f2a52-6d5c-4c3e-9a57-9d8e2f1c4b10';
const ORGANIC = '1c7a3b63-7e6d-4d4f-8b68-0e9f3a2d5c21';
const LIVE: MenuLive = {
  boards: { paid: PAID, organic: ORGANIC },
  onBoard: null,
  executeCount: 4,
};
const params = (query = '') => new URLSearchParams(query);
const build = (over: Partial<Parameters<typeof buildMenuModel>[0]> = {}) =>
  buildMenuModel({
    t,
    access: OPEN,
    pathname: '/dashboard',
    params: params(),
    rendersReady: 0,
    isAdmin: false,
    live: LIVE,
    ...over,
  });
const rowsOf = (model: ReturnType<typeof build>, id: string) =>
  model.groups.find((group) => group.id === id)?.sections.flatMap((section) => section.rows) ?? [];
const groupOf = (model: ReturnType<typeof build>, id: string) =>
  model.groups.find((group) => group.id === id);

describe('buildMenuModel', () => {
  it('leads with Live (current on /dashboard) and Chat, in the person’s words', () => {
    const model = build();
    expect(model.home).toMatchObject({ label: 'Live', href: '/dashboard', current: true });
    expect(model.home.icon).toBe(LiveIcon);
    expect(model.chat).toMatchObject({ label: 'Chat', href: '/chat', current: false });
    expect(build({ pathname: '/chat' }).chat.current).toBe(true);
  });

  it('says Inicio for a brand without Live', () => {
    expect(build({ access: { ...OPEN, hasLive: false } }).home.label).toBe(messages.navHome);
  });

  it('draws Live’s sections, named as the owner wrote them, with their tools and counts', () => {
    const model = build();
    expect(model.groups.map((group) => [group.id, group.label, group.note])).toEqual([
      ['paid', 'Canales Pagos', '3 herramientas'],
      ['organic', 'Orgánico', '4 herramientas'],
      ['creative', 'Creativos', '5 herramientas'],
      ['execute', 'Ejecutar', '4 herramientas'],
    ]);
    expect(rowsOf(model, 'creative').map((row) => [row.label, row.href])).toEqual([
      ['Lienzo', '/ai-studio'],
      ['Forge', '/forge'],
      ['Biblioteca', '/library'],
      ['Competencia', '/competitor-spy'],
      ['Modelos 3D', '/chat?new=1&prompt=cad'],
    ]);
    expect(groupOf(model, 'paid')?.sections.map((section) => section.label)).toEqual([null]);
  });

  it('ends each section with «Live», its board: a starter by id, Ejecutar by its tab', () => {
    const model = build();
    expect(groupOf(model, 'paid')?.board).toMatchObject({
      label: 'Live',
      ariaLabel: 'Live · Canales Pagos',
      href: `/dashboard?canvas=${PAID}`,
      target: { kind: 'canvas', canvasId: PAID },
      current: false,
      count: null,
    });
    expect(groupOf(model, 'execute')?.board).toMatchObject({
      ariaLabel: 'Live · Ejecutar',
      href: '/dashboard?tab=execute',
      target: { kind: 'execute' },
      count: 4,
    });
    // A brand without the Creativos starter: the section keeps its tools, with no «Live».
    expect(groupOf(model, 'creative')?.board).toBeNull();
  });

  it('puts Ejecutar’s open items on its rail entry and names it by them', () => {
    const execute = groupOf(build(), 'execute');
    expect(execute?.badge).toBe(4);
    expect(execute?.news).toBe('Ejecutar: 4 pendientes');
    expect(groupOf(build({ live: { ...LIVE, executeCount: 0 } }), 'execute')?.badge).toBeNull();
  });

  it('has no «Live» rows for a brand without Live, and no Ejecutar board', () => {
    const model = build({ access: { ...OPEN, hasLive: false }, live: undefined });
    expect(model.groups.map((group) => group.board)).toEqual([null, null, null, null]);
    expect(model.groups.map((group) => group.id)).toEqual([
      'paid',
      'organic',
      'creative',
      'execute',
    ]);
  });

  it('lights the section whose board is on screen, not the top Live entry', () => {
    const model = build({ live: { ...LIVE, onBoard: 'paid' } });
    expect(groupOf(model, 'paid')).toMatchObject({ current: true });
    expect(groupOf(model, 'paid')?.board?.current).toBe(true);
    expect(model.home.current).toBe(false);
    expect(groupOf(build({ live: { ...LIVE, onBoard: 'execute' } }), 'execute')?.current).toBe(
      true,
    );
  });

  it('Escucha is an action (no page) and says it opens in Live; Modelos 3D says «en Chat»', () => {
    const escucha = rowsOf(build(), 'organic').find((row) => row.id === 'listening');
    expect(escucha).toMatchObject({ href: null, trail: 'en Live' });
    const models = rowsOf(build(), 'creative').find((row) => row.id === 'models3d');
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
    expect(groupOf(model, 'creative')?.note).toBe('2 herramientas');
    const paidOnly = build({ access: { ...OPEN, locked: ['organic_agent'] } });
    expect(rowsOf(paidOnly, 'creative').map((row) => row.id)).toContain('models3d');
  });

  it('greys Automatizaciones with «Próximamente» where it cannot be used', () => {
    const row = rowsOf(build({ access: { ...OPEN, automations: false } }), 'execute').find(
      (one) => one.id === 'automations',
    );
    expect(row).toMatchObject({ soon: true, trail: messages.comingSoon, hot: false });
    const open = rowsOf(build(), 'execute').find((one) => one.id === 'automations');
    expect(open).toMatchObject({ soon: false, trail: null });
  });

  it('marks the page the person is on and its section; a shared tool the section it came from', () => {
    const model = build({ pathname: '/organic', params: params('tab=metrics') });
    expect(model.groups.find((group) => group.current)?.id).toBe('organic');
    expect(rowsOf(model, 'organic').find((row) => row.current)?.id).toBe('organicAnalytics');
    expect(model.home.current).toBe(false);
    const watches = build({ pathname: '/watches' });
    expect(watches.groups.filter((group) => group.current).map((group) => group.id)).toEqual([
      'paid',
    ]);
    const fromExecute = build({ pathname: '/watches', live: { ...LIVE, openedFrom: 'execute' } });
    expect(fromExecute.groups.find((group) => group.current)?.id).toBe('execute');
  });

  it('puts Forge’s ready renders on its row and Creativos’s news', () => {
    const model = build({ rendersReady: 3 });
    const forge = rowsOf(model, 'creative').find((row) => row.id === 'forge');
    expect(forge).toMatchObject({ trail: '3 listos', hot: true });
    expect(groupOf(model, 'creative')?.news).toBe('Creativos: Forge · 3 listos');
    expect(groupOf(build(), 'creative')?.news).toBeNull();
  });

  it('lists every tool once for ⌘K, Metas included, in the catalog’s order', () => {
    const ids = build().tools.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('goals');
    expect(ids).toHaveLength(14);
  });

  // NV3 a: with the Live | Canvas switch gone, Creativos › Lienzo takes its job and reopens the
  // AI Studio room the person left; ⌘K does the same.
  it('Lienzo reopens the room the person left, in the menu and in ⌘K', () => {
    const resume = '/ai-studio?roomId=9d1c6a2e-0b7f-4c1e-8f3a-5b2d7e9c4a10&resume=1';
    const model = build({ studioResume: resume });
    expect(rowsOf(model, 'creative').find((row) => row.id === 'canvas')?.href).toBe(resume);
    expect(model.tools.find((row) => row.id === 'canvas')?.href).toBe(resume);
    expect(rowsOf(build(), 'creative').find((row) => row.id === 'canvas')?.href).toBe('/ai-studio');
    // Still the current row on the studio's page, whichever room is open.
    const inStudio = build({ studioResume: resume, pathname: '/ai-studio' });
    expect(rowsOf(inStudio, 'creative').find((row) => row.id === 'canvas')?.current).toBe(true);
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
    expect(onTeam.settings.board).toBeNull();
  });
});
