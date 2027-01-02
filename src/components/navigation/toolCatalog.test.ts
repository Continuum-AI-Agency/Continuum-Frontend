// The shared tool catalog: who sees which tool (M6 a hides, M7 a greys Automatizaciones), which
// row is the current page, the left menu's sections (Live's section tabs, owner 2027-01-01 night)
// and what each default Live tab's «Herramientas» group lists.

import { describe, expect, it } from 'bun:test';
import en from '../../../messages/navigation/en.json';
import es from '../../../messages/navigation/es.json';
import ptBR from '../../../messages/navigation/pt-BR.json';
import {
  activeSectionOf,
  isSettingsRowActive,
  isToolActive,
  NAV_SECTIONS,
  SETTINGS_ROWS,
  shownSections,
  shownTabTools,
  shownTools,
  TAB_TOOLS,
  TOOLS,
  type ToolAccess,
  type ToolId,
  toolState,
  UNSECTIONED_TOOLS,
} from './toolCatalog';

const EVERYTHING: ToolAccess = { locked: [], automations: true, hasLive: true };
const params = (query = '') => new URLSearchParams(query);
const ids = (tools: { id: string }[]) => tools.map((tool) => tool.id);

describe('toolState', () => {
  it('opens every tool for a brand with every product, Live and automations access', () => {
    for (const tool of Object.values(TOOLS)) expect(toolState(tool, EVERYTHING)).toBe('open');
  });

  it('hides a tool whose product the plan lacks, with no lock state to draw', () => {
    const noOrganic = { ...EVERYTHING, locked: ['organic_agent'] as const };
    expect(toolState(TOOLS.calendar, noOrganic)).toBe('hidden');
    expect(toolState(TOOLS.organicAnalytics, noOrganic)).toBe('hidden');
    expect(toolState(TOOLS.library, noOrganic)).toBe('open');
    const noPaid = { ...EVERYTHING, locked: ['paid_media'] as const };
    for (const id of ['forge', 'reports', 'optimizer'] as const) {
      expect(toolState(TOOLS[id], noPaid)).toBe('hidden');
    }
    expect(toolState(TOOLS.canvas, { ...EVERYTHING, locked: ['studio'] })).toBe('hidden');
  });

  it('keeps Modelos 3D while either chat plan remains, like the chat itself', () => {
    expect(toolState(TOOLS.models3d, { ...EVERYTHING, locked: ['paid_media'] })).toBe('open');
    expect(
      toolState(TOOLS.models3d, { ...EVERYTHING, locked: ['paid_media', 'organic_agent'] }),
    ).toBe('hidden');
  });

  it('greys Automatizaciones where the access rule says no, and never hides it', () => {
    expect(toolState(TOOLS.automations, { ...EVERYTHING, automations: false })).toBe('soon');
    expect(toolState(TOOLS.adWatches, { ...EVERYTHING, automations: false })).toBe('open');
  });

  it('hides Escucha for a brand without Live, since it is a Live sheet', () => {
    expect(toolState(TOOLS.listening, { ...EVERYTHING, hasLive: false })).toBe('hidden');
    expect(toolState(TOOLS.goals, { ...EVERYTHING, hasLive: false })).toBe('open');
  });
});

describe('shownSections', () => {
  it('draws Live’s sections in order, each with its tab’s tools', () => {
    const sections = shownSections(EVERYTHING);
    expect(sections.map((section) => [section.id, section.labelKey, section.count])).toEqual([
      ['paid', 'navTabPaid', 3],
      ['organic', 'navTabOrganic', 4],
      ['creative', 'navTabCreative', 5],
      ['execute', 'navTabExecute', 4],
    ]);
    expect(sections.map((section) => ids(section.tools))).toEqual([
      ['optimizer', 'reports', 'adWatches'],
      ['calendar', 'organicAnalytics', 'commentRules', 'listening'],
      ['canvas', 'forge', 'library', 'competition', 'models3d'],
      ['optimizer', 'adWatches', 'commentRules', 'automations'],
    ]);
  });

  it('loses no tool of the old groups: each sits in a section, or in ⌘K and Ahora’s index', () => {
    const inSections = new Set(shownSections(EVERYTHING).flatMap((section) => ids(section.tools)));
    const all = Object.keys(TOOLS) as ToolId[];
    expect(all.filter((id) => !inSections.has(id))).toEqual([...UNSECTIONED_TOOLS]);
    expect(UNSECTIONED_TOOLS).toEqual(['goals']);
    // Metas stays the first of Ahora's «Herramientas».
    expect(TAB_TOOLS.now[0]?.id).toBe('goals');
  });

  it('drops hidden tools and counts the grey one; a section keeps its ungated tools', () => {
    const access: ToolAccess = {
      locked: ['studio', 'paid_media', 'organic_agent'],
      automations: false,
      hasLive: false,
    };
    const sections = shownSections(access);
    expect(sections.map((section) => [section.id, ids(section.tools)])).toEqual([
      ['paid', ['adWatches']],
      ['organic', ['commentRules']],
      ['creative', ['library', 'competition']],
      ['execute', ['adWatches', 'commentRules', 'automations']],
    ]);
    const execute = sections.find((section) => section.id === 'execute');
    expect(execute?.count).toBe(3);
    expect(execute?.tools.at(-1)).toMatchObject({ id: 'automations', state: 'soon' });
  });
});

describe('shownTabTools', () => {
  it('lists each default tab’s tools in the approved order', () => {
    expect(ids(shownTabTools('now', EVERYTHING))).toEqual([
      'goals',
      'reports',
      'competition',
      'listening',
    ]);
    expect(ids(shownTabTools('paid', EVERYTHING))).toEqual(['optimizer', 'reports', 'adWatches']);
    expect(ids(shownTabTools('organic', EVERYTHING))).toEqual([
      'calendar',
      'organicAnalytics',
      'commentRules',
      'listening',
    ]);
    expect(ids(shownTabTools('creative', EVERYTHING))).toEqual([
      'canvas',
      'forge',
      'library',
      'competition',
      'models3d',
    ]);
    expect(ids(shownTabTools('execute', EVERYTHING))).toEqual([
      'optimizer',
      'adWatches',
      'commentRules',
      'automations',
    ]);
  });

  it('says each tool’s line for the tab it sits in', () => {
    const now = shownTabTools('now', EVERYTHING);
    const paid = shownTabTools('paid', EVERYTHING);
    expect(now.find((tool) => tool.id === 'reports')?.hintKey).toBe('navHintReportsReady');
    expect(paid.find((tool) => tool.id === 'reports')?.hintKey).toBe('navHintReportsPaid');
  });

  it('hides what the brand cannot use, Automatizaciones included where it is grey', () => {
    const access: ToolAccess = { locked: ['paid_media'], automations: false, hasLive: true };
    expect(ids(shownTabTools('execute', access))).toEqual(['adWatches', 'commentRules']);
    expect(ids(shownTabTools('paid', access))).toEqual(['adWatches']);
  });
});

describe('shownTools', () => {
  it('keeps the order asked for and marks each state', () => {
    const access = { ...EVERYTHING, automations: false };
    expect(shownTools(['automations', 'goals'], access)).toMatchObject([
      { id: 'automations', state: 'soon' },
      { id: 'goals', state: 'open' },
    ]);
  });
});

describe('isToolActive', () => {
  it('needs every query param a tool’s link carries', () => {
    expect(isToolActive(TOOLS.calendar, '/organic', params('tab=planner'))).toBe(true);
    expect(isToolActive(TOOLS.calendar, '/organic', params('tab=metrics'))).toBe(false);
    expect(isToolActive(TOOLS.organicAnalytics, '/organic', params('tab=metrics&x=1'))).toBe(true);
    expect(isToolActive(TOOLS.calendar, '/organic/other', params('tab=planner'))).toBe(false);
  });

  it('matches a plain page and its sub-pages, never a sibling that shares a prefix', () => {
    expect(isToolActive(TOOLS.forge, '/forge', params())).toBe(true);
    expect(isToolActive(TOOLS.forge, '/forge/projects/1', params())).toBe(true);
    expect(isToolActive(TOOLS.forge, '/forgery', params())).toBe(false);
  });

  it('never marks an action as a page', () => {
    expect(isToolActive(TOOLS.listening, '/dashboard', params())).toBe(false);
  });
});

describe('activeSectionOf', () => {
  it('names the section holding the current page, or none', () => {
    const sections = shownSections(EVERYTHING);
    expect(activeSectionOf(sections, '/library', params())).toBe('creative');
    expect(activeSectionOf(sections, '/organic', params('tab=planner'))).toBe('organic');
    expect(activeSectionOf(sections, '/automations', params())).toBe('execute');
    expect(activeSectionOf(sections, '/goals', params())).toBe(null);
    expect(activeSectionOf(sections, '/dashboard', params())).toBe(null);
    expect(activeSectionOf(sections, '/settings', params())).toBe(null);
  });

  it('a tool in two sections lights the one it was opened from, else the first that lists it', () => {
    const sections = shownSections(EVERYTHING);
    expect(activeSectionOf(sections, '/watches', params())).toBe('paid');
    expect(activeSectionOf(sections, '/watches', params(), 'execute')).toBe('execute');
    // A remembered section that does not hold the page is ignored.
    expect(activeSectionOf(sections, '/library', params(), 'execute')).toBe('creative');
  });
});

describe('isSettingsRowActive', () => {
  it('marks a settings page and its sub-pages; «Todos los ajustes» only on /settings', () => {
    const all = SETTINGS_ROWS.find((row) => row.id === 'all');
    const team = SETTINGS_ROWS.find((row) => row.id === 'team');
    if (!all || !team) throw new Error('settings rows missing');
    expect(isSettingsRowActive(all, '/settings')).toBe(true);
    expect(isSettingsRowActive(all, '/settings/members')).toBe(false);
    expect(isSettingsRowActive(team, '/settings/members')).toBe(true);
  });

  it('keeps Administración for app admins only', () => {
    expect(SETTINGS_ROWS.filter((row) => row.adminOnly).map((row) => row.href)).toEqual(['/admin']);
  });
});

describe('copy', () => {
  const keys = [
    ...Object.values(TOOLS).map((tool) => tool.labelKey),
    ...NAV_SECTIONS.map((section) => section.labelKey),
    'navTabLive',
    'navTabLiveAria',
    ...SETTINGS_ROWS.map((row) => row.labelKey),
    ...Object.values(TAB_TOOLS).flatMap((tools) => tools.map((tool) => tool.hintKey)),
  ];

  it('names the sections as the owner wrote them, per language', () => {
    const names = (catalog: Record<string, string>) =>
      NAV_SECTIONS.map((section) => catalog[section.labelKey]);
    expect(names(es as Record<string, string>)).toEqual([
      'Canales Pagos',
      'Orgánico',
      'Creativos',
      'Ejecutar',
    ]);
    expect(names(en as Record<string, string>)).toEqual(['Paid', 'Organic', 'Create', 'Execute']);
    for (const catalog of [es, en, ptBR] as Record<string, string>[]) {
      expect(catalog.navTabLive).toBe('Live');
    }
  });

  it('has every label and line in es, en and pt-BR', () => {
    for (const catalog of [es, en, ptBR] as Record<string, string>[]) {
      expect(keys.filter((key) => !catalog[key])).toEqual([]);
    }
  });

  it('never names the chat engine to a user', () => {
    for (const catalog of [es, en, ptBR] as Record<string, string>[]) {
      expect(keys.filter((key) => /jaina/i.test(catalog[key] ?? ''))).toEqual([]);
    }
  });
});
